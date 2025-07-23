const { Pool } = require('pg');
const fetch = require('node-fetch');
const dotenv = require('dotenv');
const logger = require('../src/logger');

// Load environment variables
dotenv.config();

class PromotionService {
  constructor() {
    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL
    });
    
    this.ggaiEndpoint = process.env.GGAI_ENDPOINT || 'https://api.ggai.com/artifact/';
    this.terratoneEndpoint = process.env.TERRATONE_ENDPOINT || 'https://api.terratone.com/note/';
    this.ggaiApiKey = process.env.GG_API_KEY;
    this.terratoneApiKey = process.env.TERRATONE_API_KEY;
    
    if (!this.ggaiApiKey) {
      logger.warn('⚠️ GG_API_KEY not found in environment variables');
    }
    if (!this.terratoneApiKey) {
      logger.warn('⚠️ TERRATONE_API_KEY not found in environment variables');
    }
  }

  async getApprovedUnpromotedArtifacts() {
    const query = `
      SELECT 
        a.id,
        a.source,
        a.source_id,
        a.author,
        a.content,
        a.posted_at,
        a.relevance_score,
        a.created_at,
        a.raw_data
      FROM artifacts a
      LEFT JOIN promotion_log pl_ggai ON a.id = pl_ggai.artifact_id AND pl_ggai.target = 'gg_ai'
      LEFT JOIN promotion_log pl_terratone ON a.id = pl_terratone.artifact_id AND pl_terratone.target = 'terratone'
      WHERE a.status = 'approved'
        AND (pl_ggai.status IS NULL OR pl_ggai.status = 'failed')
        AND (pl_terratone.status IS NULL OR pl_terratone.status = 'failed')
      ORDER BY a.created_at ASC
      LIMIT 50
    `;
    
    const result = await this.pool.query(query);
    return result.rows;
  }

  async promoteToGGAI(artifact) {
    if (!this.ggaiApiKey) {
      logger.error('❌ Cannot promote to GGAI: API key not configured');
      return { success: false, error: 'API key not configured' };
    }

    try {
      const payload = {
        id: `scrapeagent_${artifact.id}`,
        source: artifact.source,
        sourceId: artifact.source_id,
        author: artifact.author,
        content: artifact.content,
        postedAt: artifact.posted_at,
        relevanceScore: artifact.relevance_score,
        createdAt: artifact.created_at,
        metadata: {
          scrapeAgentId: artifact.id,
          originalRawData: artifact.raw_data
        }
      };

      const response = await fetch(this.ggaiEndpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.ggaiApiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'ScrapeAgent/1.0'
        },
        body: JSON.stringify(payload),
        timeout: 30000
      });

      if (response.ok) {
        const responseData = await response.json();
        logger.info(`✅ Successfully promoted artifact ${artifact.id} to GGAI`);
        return { success: true, data: responseData };
      } else {
        const errorText = await response.text();
        logger.error(`❌ GGAI promotion failed for artifact ${artifact.id}: ${response.status} ${errorText}`);
        return { success: false, error: `HTTP ${response.status}: ${errorText}` };
      }
    } catch (error) {
      logger.error(`❌ GGAI promotion error for artifact ${artifact.id}:`, error);
      return { success: false, error: error.message };
    }
  }

  async promoteToTerratone(artifact) {
    if (!this.terratoneApiKey) {
      logger.error('❌ Cannot promote to Terratone: API key not configured');
      return { success: false, error: 'API key not configured' };
    }

    try {
      const payload = {
        id: `scrapeagent_${artifact.id}`,
        title: `${artifact.source} post by ${artifact.author}`,
        content: artifact.content,
        author: artifact.author,
        source: artifact.source,
        posted_at: artifact.posted_at,
        relevance_score: artifact.relevance_score,
        tags: ['scrapeagent', artifact.source],
        metadata: {
          scrapeAgentId: artifact.id,
          sourceId: artifact.source_id
        }
      };

      const response = await fetch(this.terratoneEndpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.terratoneApiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'ScrapeAgent/1.0'
        },
        body: JSON.stringify(payload),
        timeout: 30000
      });

      if (response.ok) {
        const responseData = await response.json();
        logger.info(`✅ Successfully promoted artifact ${artifact.id} to Terratone`);
        return { success: true, data: responseData };
      } else {
        const errorText = await response.text();
        logger.error(`❌ Terratone promotion failed for artifact ${artifact.id}: ${response.status} ${errorText}`);
        return { success: false, error: `HTTP ${response.status}: ${errorText}` };
      }
    } catch (error) {
      logger.error(`❌ Terratone promotion error for artifact ${artifact.id}:`, error);
      return { success: false, error: error.message };
    }
  }

  async updatePromotionLog(artifactId, target, status, error = null) {
    const query = `
      INSERT INTO promotion_log (artifact_id, target, status, attempts, last_attempt, error_message)
      VALUES ($1, $2, $3, 1, NOW(), $4)
      ON CONFLICT (artifact_id, target)
      DO UPDATE SET
        status = $3,
        attempts = promotion_log.attempts + 1,
        last_attempt = NOW(),
        error_message = $4
    `;
    
    await this.pool.query(query, [artifactId, target, status, error]);
  }

  async runPromotionCycle() {
    logger.info('🚀 Starting promotion cycle...');
    
    try {
      const artifacts = await this.getApprovedUnpromotedArtifacts();
      
      if (artifacts.length === 0) {
        logger.info('✅ No artifacts to promote');
        return;
      }

      logger.info(`📊 Found ${artifacts.length} artifacts to promote`);

      for (const artifact of artifacts) {
        logger.info(`📤 Processing artifact ${artifact.id} from ${artifact.source}`);

        // Promote to GGAI
        const ggaiResult = await this.promoteToGGAI(artifact);
        await this.updatePromotionLog(
          artifact.id, 
          'gg_ai', 
          ggaiResult.success ? 'success' : 'failed',
          ggaiResult.error
        );

        // Promote to Terratone
        const terratoneResult = await this.promoteToTerratone(artifact);
        await this.updatePromotionLog(
          artifact.id, 
          'terratone', 
          terratoneResult.success ? 'success' : 'failed',
          terratoneResult.error
        );

        // Brief delay between promotions
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      logger.info('✅ Promotion cycle completed');
    } catch (error) {
      logger.error('❌ Promotion cycle failed:', error);
      throw error;
    }
  }

  async getPromotionStats() {
    const query = `
      SELECT 
        target,
        status,
        COUNT(*) as count,
        MAX(last_attempt) as last_attempt
      FROM promotion_log
      GROUP BY target, status
      ORDER BY target, status
    `;
    
    const result = await this.pool.query(query);
    return result.rows;
  }

  async close() {
    await this.pool.end();
  }
}

// CLI usage
if (require.main === module) {
  const service = new PromotionService();
  
  const command = process.argv[2];
  
  async function main() {
    try {
      switch (command) {
        case 'run':
          await service.runPromotionCycle();
          break;
        case 'stats':
          const stats = await service.getPromotionStats();
          console.log('📊 Promotion Statistics:');
          console.table(stats);
          break;
        case 'scheduled':
          // Run every 30 minutes
          setInterval(async () => {
            try {
              await service.runPromotionCycle();
            } catch (error) {
              logger.error('Scheduled promotion failed:', error);
            }
          }, 30 * 60 * 1000);
          
          logger.info('⏰ Scheduled promotion service started (30min intervals)');
          // Keep the process running
          process.on('SIGINT', async () => {
            logger.info('👋 Shutting down promotion service...');
            await service.close();
            process.exit(0);
          });
          break;
        default:
          console.log(`
Usage: node promotion-script.js <command>

Commands:
  run       - Run promotion cycle once
  stats     - Show promotion statistics  
  scheduled - Run promotion service on schedule (30min intervals)
          `);
      }
    } catch (error) {
      logger.error('Script failed:', error);
      process.exit(1);
    } finally {
      if (command !== 'scheduled') {
        await service.close();
      }
    }
  }
  
  main();
}

module.exports = PromotionService; 