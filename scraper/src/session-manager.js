const fs = require('fs').promises;
const path = require('path');
const logger = require('./logger');

class SessionManager {
  constructor(sessionDir = './sessions') {
    this.sessionDir = sessionDir;
    this.currentSession = null;
    this.sessionRotationCount = 0;
    this.maxSessionAge = 24 * 60 * 60 * 1000; // 24 hours
    this.maxRequestsPerSession = 100; // Rotate after 100 requests
  }

  /**
   * Initialize session directory
   */
  async init() {
    try {
      await fs.mkdir(this.sessionDir, { recursive: true });
      logger.info(`📁 Session directory initialized: ${this.sessionDir}`);
    } catch (error) {
      logger.error("❌ Failed to initialize session directory:", error.message);
      throw error;
    }
  }

  /**
   * Get available session files
   */
  async getAvailableSessions() {
    try {
      const files = await fs.readdir(this.sessionDir);
      const sessionFiles = files.filter(file => file.endsWith('.json') && file.startsWith('session_'));
      
      const sessions = [];
      for (const file of sessionFiles) {
        try {
          const filePath = path.join(this.sessionDir, file);
          const stats = await fs.stat(filePath);
          const content = await fs.readFile(filePath, 'utf8');
          const sessionData = JSON.parse(content);
          
          sessions.push({
            filename: file,
            path: filePath,
            lastModified: stats.mtime,
            age: Date.now() - stats.mtime.getTime(),
            requestCount: sessionData.requestCount || 0,
            isValid: this.isSessionValid(sessionData, stats.mtime)
          });
        } catch (error) {
          logger.warn(`⚠️ Failed to read session file ${file}:`, error.message);
        }
      }
      
      // Sort by last modified (newest first)
      sessions.sort((a, b) => b.lastModified - a.lastModified);
      
      return sessions;
    } catch (error) {
      logger.error("❌ Failed to get available sessions:", error.message);
      return [];
    }
  }

  /**
   * Check if session is still valid
   */
  isSessionValid(sessionData, lastModified) {
    const age = Date.now() - lastModified.getTime();
    const requestCount = sessionData.requestCount || 0;
    
    return age < this.maxSessionAge && 
           requestCount < this.maxRequestsPerSession &&
           sessionData.cookies && 
           Array.isArray(sessionData.cookies) &&
           sessionData.cookies.length > 0;
  }

  /**
   * Load best available session
   */
  async loadBestSession() {
    const sessions = await this.getAvailableSessions();
    const validSessions = sessions.filter(s => s.isValid);
    
    if (validSessions.length === 0) {
      logger.info("📝 No valid sessions found, will create new session after login");
      return null;
    }

    // Use oldest valid session to distribute usage
    const selectedSession = validSessions[validSessions.length - 1];
    
    try {
      const content = await fs.readFile(selectedSession.path, 'utf8');
      const sessionData = JSON.parse(content);
      
      this.currentSession = {
        ...sessionData,
        filename: selectedSession.filename,
        path: selectedSession.path
      };
      
      logger.info(`🍪 Loaded session: ${selectedSession.filename} (age: ${Math.floor(selectedSession.age / 1000 / 60)} mins, requests: ${sessionData.requestCount || 0})`);
      return sessionData;
      
    } catch (error) {
      logger.error("❌ Failed to load session:", error.message);
      return null;
    }
  }

  /**
   * Save current session
   */
  async saveSession(cookies, userAgent, additionalData = {}) {
    if (!cookies || cookies.length === 0) {
      logger.warn("⚠️ No cookies to save");
      return;
    }

    const sessionData = {
      cookies: cookies,
      userAgent: userAgent,
      savedAt: new Date().toISOString(),
      requestCount: 0,
      ...additionalData
    };

    const filename = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.json`;
    const filePath = path.join(this.sessionDir, filename);

    try {
      await fs.writeFile(filePath, JSON.stringify(sessionData, null, 2));
      
      this.currentSession = {
        ...sessionData,
        filename: filename,
        path: filePath
      };
      
      logger.info(`💾 Session saved: ${filename}`);
      
      // Cleanup old sessions
      await this.cleanupOldSessions();
      
    } catch (error) {
      logger.error("❌ Failed to save session:", error.message);
    }
  }

  /**
   * Update request count for current session
   */
  async incrementRequestCount() {
    if (!this.currentSession) return;

    try {
      this.currentSession.requestCount = (this.currentSession.requestCount || 0) + 1;
      
      const sessionData = {
        ...this.currentSession,
        lastRequestAt: new Date().toISOString()
      };
      
      delete sessionData.filename;
      delete sessionData.path;
      
      await fs.writeFile(this.currentSession.path, JSON.stringify(sessionData, null, 2));
      
      logger.debug(`📊 Request count updated: ${this.currentSession.requestCount}`);
      
    } catch (error) {
      logger.error("❌ Failed to update request count:", error.message);
    }
  }

  /**
   * Check if current session needs rotation
   */
  shouldRotateSession() {
    if (!this.currentSession) return false;
    
    const age = Date.now() - new Date(this.currentSession.savedAt).getTime();
    const requestCount = this.currentSession.requestCount || 0;
    
    const shouldRotate = age > this.maxSessionAge || requestCount >= this.maxRequestsPerSession;
    
    if (shouldRotate) {
      logger.info(`🔄 Session rotation needed - Age: ${Math.floor(age / 1000 / 60)} mins, Requests: ${requestCount}`);
    }
    
    return shouldRotate;
  }

  /**
   * Get session rotation strategy
   */
  getRotationStrategy() {
    // Different rotation patterns to avoid detection
    const strategies = [
      { delay: 30 * 60 * 1000, reason: 'regular_rotation' },      // 30 minutes
      { delay: 60 * 60 * 1000, reason: 'hourly_rotation' },      // 1 hour
      { delay: 2 * 60 * 60 * 1000, reason: 'extended_rotation' }, // 2 hours
      { delay: 10 * 60 * 1000, reason: 'quick_rotation' }        // 10 minutes (if issues detected)
    ];

    // Select strategy based on session rotation count
    const strategyIndex = this.sessionRotationCount % strategies.length;
    return strategies[strategyIndex];
  }

  /**
   * Create session backup before rotation
   */
  async backupCurrentSession() {
    if (!this.currentSession) return;

    try {
      const backupDir = path.join(this.sessionDir, 'backups');
      await fs.mkdir(backupDir, { recursive: true });
      
      const backupFilename = `backup_${this.currentSession.filename}`;
      const backupPath = path.join(backupDir, backupFilename);
      
      const sessionData = { ...this.currentSession };
      delete sessionData.filename;
      delete sessionData.path;
      
      await fs.writeFile(backupPath, JSON.stringify(sessionData, null, 2));
      logger.info(`💾 Session backup created: ${backupFilename}`);
      
    } catch (error) {
      logger.error("❌ Failed to backup session:", error.message);
    }
  }

  /**
   * Cleanup old sessions
   */
  async cleanupOldSessions() {
    try {
      const sessions = await this.getAvailableSessions();
      const expiredSessions = sessions.filter(s => !s.isValid);
      
      if (expiredSessions.length === 0) {
        logger.debug("🧹 No expired sessions to cleanup");
        return;
      }
      
      let cleanedCount = 0;
      for (const session of expiredSessions) {
        try {
          await fs.unlink(session.path);
          cleanedCount++;
          logger.debug(`🗑️ Removed expired session: ${session.filename}`);
        } catch (error) {
          logger.warn(`⚠️ Failed to remove session ${session.filename}:`, error.message);
        }
      }
      
      if (cleanedCount > 0) {
        logger.info(`🧹 Cleaned up ${cleanedCount} expired sessions`);
      }
      
    } catch (error) {
      logger.error("❌ Failed to cleanup old sessions:", error.message);
    }
  }

  /**
   * Get session statistics
   */
  async getSessionStats() {
    try {
      const sessions = await this.getAvailableSessions();
      const validSessions = sessions.filter(s => s.isValid);
      const expiredSessions = sessions.filter(s => !s.isValid);
      
      return {
        total: sessions.length,
        valid: validSessions.length,
        expired: expiredSessions.length,
        currentSession: this.currentSession ? {
          filename: this.currentSession.filename,
          age: Date.now() - new Date(this.currentSession.savedAt).getTime(),
          requestCount: this.currentSession.requestCount || 0
        } : null
      };
    } catch (error) {
      logger.error("❌ Failed to get session stats:", error.message);
      return { total: 0, valid: 0, expired: 0, currentSession: null };
    }
  }

  /**
   * Force session rotation
   */
  async rotateSession() {
    if (this.currentSession) {
      await this.backupCurrentSession();
      this.sessionRotationCount++;
      logger.info(`🔄 Session rotated (count: ${this.sessionRotationCount})`);
    }
    
    this.currentSession = null;
    
    // Clean up expired sessions during rotation
    await this.cleanupOldSessions();
    
    return await this.loadBestSession();
  }
}

module.exports = SessionManager;