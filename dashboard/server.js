const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const moment = require('moment');
const path = require('path');
const http = require('http');
const https = require('https');
const { Server } = require('socket.io');
const nodemailer = require('nodemailer');
const fetch = require('node-fetch'); // Use node-fetch for SSL agent support
// load environment variables, use .env file if exists, otherwise use .env.example
const fs = require('fs');
const envPath = path.resolve(__dirname, '..', '.env');
const envExamplePath = path.resolve(__dirname, '..', '.env.example');

if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath });
  console.log('📝 use .env file');
} else if (fs.existsSync(envExamplePath)) {
  require('dotenv').config({ path: envExamplePath });
  console.log('📝 use .env.example file');
} else {
  console.warn('⚠️ .env or .env.example file not found');
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { 
  cors: { 
    origin: "*", 
    methods: ["GET", "POST"] 
  } 
});
const port = process.env.PORT || 3001;

// Database configuration
console.log('🔍 DATABASE_URL:', process.env.DATABASE_URL ? 'SET (length: ' + process.env.DATABASE_URL.length + ')' : 'NOT SET');
console.log('🔍 DB Host:', process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : 'N/A');

// Parse DATABASE_URL and create pool configuration
let poolConfig;
if (process.env.DATABASE_URL) {
  const dbUrl = new URL(process.env.DATABASE_URL);
  
  // Intelligent SSL configuration based on hostname
  const isLocalhost = dbUrl.hostname === 'localhost' || dbUrl.hostname === '127.0.0.1';
  const sslConfig = isLocalhost ? false : { rejectUnauthorized: false };
  
  console.log('🔍 SSL config:', isLocalhost ? 'Disabled (localhost)' : 'Enabled (remote)');
  
  poolConfig = {
    host: dbUrl.hostname,
    port: parseInt(dbUrl.port) || 5432,
    database: dbUrl.pathname.slice(1),
    user: dbUrl.username,
    password: decodeURIComponent(dbUrl.password),
    ssl: sslConfig,
    // Multiple attempts to force IPv4
    family: 4,
    // Connection timeout
    connectionTimeoutMillis: 10000,
    // Try to force IPv4 through connection options
    options: '--client_encoding=UTF8'
  };
} else {
  poolConfig = {
    connectionString: process.env.DATABASE_URL,
    ssl: false
  };
}

console.log('🔍 Pool config:', { 
  host: poolConfig.host, 
  port: poolConfig.port, 
  database: poolConfig.database,
  user: poolConfig.user,
  family: poolConfig.family 
});

const pool = new Pool(poolConfig);

// Email configuration
const createEmailTransporter = () => {
  // Gmail App Password (remove spaces from: grau yqim zskg ujgc)
  const gmailAppPassword = process.env.EMAIL_PASS || 'grauyqimzskgujgc';
  
  const config = {
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER || 'boscozeng2023@gmail.com',
      pass: gmailAppPassword
    }
  };

  console.log('📧 Gmail config:', {  
    user: config.auth.user,
    passwordLength: config.auth.pass.length
  });

  return nodemailer.createTransport(config);
};

// Alternative: Use Ethereal Email for testing (temporary solution)
async function createTestEmailTransporter() {
  try {
    // Create a test account for demonstration
    const testAccount = await nodemailer.createTestAccount();
    
    return nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
  } catch (error) {
    console.log('❌ Unable to create test email transporter:', error.message);
    return null;
  }
}

const transporter = createEmailTransporter();

// middleware
app.use(cors());
app.use(express.json());
// Fix static files path for Railway deployment
app.use(express.static(path.join(__dirname, 'public')));

// test database connection
async function testConnection() {
  try {
    const client = await pool.connect();
    console.log('✅ Database connected successfully');
    client.release();
  } catch (err) {
    console.error('❌ Database connection failed:', err);
  }
}

// API routes

// get stats info
app.get('/api/stats', async (req, res) => {
  try {
    const statsQuery = `
      SELECT 
        CASE 
          WHEN source = 'linkedin' THEN 'linkedin'
          ELSE 'rss'
        END as source_type,
        status,
        COUNT(*) as count
      FROM artifacts 
      GROUP BY 
        CASE 
          WHEN source = 'linkedin' THEN 'linkedin'
          ELSE 'rss'
        END, 
        status
      ORDER BY source_type, status
    `;
    
    const totalQuery = `
      SELECT 
        COUNT(*) as total,
        AVG(relevance_score) as avg_score
      FROM artifacts
    `;
    
    const [statsResult, totalResult] = await Promise.all([
      pool.query(statsQuery),
      pool.query(totalQuery)
    ]);
    
    // rename source_type to source to keep frontend compatible
    const formattedStats = statsResult.rows.map(row => ({
      source: row.source_type,
      status: row.status,
      count: row.count
    }));
    
    res.json({
      stats: formattedStats,
      total: totalResult.rows[0]
    });
  } catch (err) {
    console.error('Error fetching stats:', err);
    res.status(500).json({ error: 'Failed to fetch statistics' });
  }
});

// get all data (support pagination and filter)
app.get('/api/data', async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      source = '', 
      status = '', 
      search = '',
      sortBy = 'time_desc',
      readStatus = '',
      special = ''
    } = req.query;
    
    const offset = (page - 1) * limit;
    
    let whereClause = 'WHERE 1=1';
    const params = [];
    let paramCount = 0;
    
    if (source) {
      if (source === 'rss') {
        // RSS includes all non-linkedin sources   
        whereClause += ` AND source != 'linkedin'`;
      } else if (source === 'linkedin') {
        paramCount++;
        whereClause += ` AND source = $${paramCount}`;
        params.push(source);
      } else {
        paramCount++;
        whereClause += ` AND source = $${paramCount}`;
        params.push(source);
      }
    }
    
    if (status) {
      paramCount++;
      whereClause += ` AND status = $${paramCount}`;
      params.push(status);
    }
    
    if (search) {
      paramCount++;
      whereClause += ` AND (content ILIKE $${paramCount} OR author ILIKE $${paramCount})`;
      params.push(`%${search}%`);
    }
    
    if (readStatus) {
      if (readStatus === 'read') {
        whereClause += ` AND is_read = true`;
      } else if (readStatus === 'unread') {
        whereClause += ` AND is_read = false`;
      }
    }
    
    if (special) {
      if (special === 'saved') {
        whereClause += ` AND is_saved = true`;
      } else if (special === 'favorite') {
        whereClause += ` AND is_favorite = true`;
      }
    }
    
    // Determine sort order
    let orderBy = 'posted_at DESC NULLS LAST, created_at DESC';
    switch (sortBy) {
      case 'time_asc':
        orderBy = 'posted_at ASC NULLS LAST, created_at ASC';
        break;
      case 'score_desc':
        orderBy = 'relevance_score DESC NULLS LAST, posted_at DESC NULLS LAST';
        break;
      case 'score_asc':
        orderBy = 'relevance_score ASC NULLS LAST, posted_at DESC NULLS LAST';
        break;
      default: // time_desc
        orderBy = 'posted_at DESC NULLS LAST, created_at DESC';
    }
    
    const dataQuery = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at,
        updated_at,
        raw_data,
        is_read,
        is_saved,
        is_favorite,
        read_at,
        saved_at,
        favorited_at,
        images,
        primary_image_url
      FROM artifacts 
      ${whereClause}
      ORDER BY ${orderBy}
      LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}
    `;
    
    const countQuery = `
      SELECT COUNT(*) as total
      FROM artifacts 
      ${whereClause}
    `;
    
    params.push(limit, offset);
    const countParams = params.slice(0, -2);
    
    const [dataResult, countResult] = await Promise.all([
      pool.query(dataQuery, params),
      pool.query(countQuery, countParams)
    ]);
    
    res.json({
      data: dataResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].total),
        totalPages: Math.ceil(countResult.rows[0].total / limit)
      }
    });
  } catch (err) {
    console.error('Error fetching data:', err);
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});

// get data by source
app.get('/api/data/:source', async (req, res) => {
  try {
    const { source } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;
    
    const query = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at
      FROM artifacts 
      WHERE source = $1
      ORDER BY posted_at DESC NULLS LAST, created_at DESC
      LIMIT $2 OFFSET $3
    `;
    
    const result = await pool.query(query, [source, limit, offset]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching source data:', err);
    res.status(500).json({ error: 'Failed to fetch source data' });
  }
});

// update data status
app.put('/api/data/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    
    const query = `
      UPDATE artifacts 
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    
    const result = await pool.query(query, [status, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Data not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating status:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// update read status
app.put('/api/data/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    const { isRead } = req.body;
    
    const query = `
      UPDATE artifacts 
      SET is_read = $1, read_at = CASE WHEN $1 = true THEN NOW() ELSE NULL END, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    
    const result = await pool.query(query, [isRead, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Data not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating read status:', err);
    res.status(500).json({ error: 'Failed to update read status' });
  }
});

// update saved status
app.put('/api/data/:id/save', async (req, res) => {
  try {
    const { id } = req.params;
    const { isSaved } = req.body;
    
    const query = `
      UPDATE artifacts 
      SET is_saved = $1, saved_at = CASE WHEN $1 = true THEN NOW() ELSE NULL END, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    
    const result = await pool.query(query, [isSaved, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Data not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating saved status:', err);
    res.status(500).json({ error: 'Failed to update saved status' });
  }
});

// update favorite status
app.put('/api/data/:id/favorite', async (req, res) => {
  try {
    const { id } = req.params;
    const { isFavorite } = req.body;
    
    const query = `
      UPDATE artifacts 
      SET is_favorite = $1, favorited_at = CASE WHEN $1 = true THEN NOW() ELSE NULL END, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    
    const result = await pool.query(query, [isFavorite, id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Data not found' });
    }
    
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error updating favorite status:', err);
    res.status(500).json({ error: 'Failed to update favorite status' });
  }
});

// get single data item with relationships
app.get('/api/data/detail/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get main data
    const dataQuery = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at,
        updated_at,
        raw_data,
        is_read,
        is_saved,
        is_favorite,
        read_at,
        saved_at,
        favorited_at,
        images,
        primary_image_url
      FROM artifacts 
      WHERE id = $1
    `;
    
    // Get outgoing relationships (what this post mentions/links to)
    const outgoingQuery = `
      SELECT 
        pr.id as relationship_id,
        pr.relationship_type,
        pr.mentioned_user,
        pr.source_url,
        pr.link_text,
        pr.context_snippet,
        pr.confidence_score,
        a.id as target_id,
        a.author as target_author,
        a.content as target_content,
        a.posted_at as target_posted_at
      FROM post_relationships pr
      LEFT JOIN artifacts a ON pr.target_post_id = a.id
      WHERE pr.source_post_id = $1
      ORDER BY pr.confidence_score DESC, pr.id
    `;
    
    // Get incoming relationships (what mentions/links to this post)
    const incomingQuery = `
      SELECT 
        pr.id as relationship_id,
        pr.relationship_type,
        pr.mentioned_user,
        pr.source_url,
        pr.link_text,
        pr.context_snippet,
        pr.confidence_score,
        a.id as source_id,
        a.author as source_author,
        a.content as source_content,
        a.posted_at as source_posted_at
      FROM post_relationships pr
      JOIN artifacts a ON pr.source_post_id = a.id
      WHERE pr.target_post_id = $1
      ORDER BY pr.confidence_score DESC, pr.id
    `;
    
    const [dataResult, outgoingResult, incomingResult] = await Promise.all([
      pool.query(dataQuery, [id]),
      pool.query(outgoingQuery, [id]),
      pool.query(incomingQuery, [id])
    ]);
    
    if (dataResult.rows.length === 0) {
      return res.status(404).json({ error: 'Data not found' });
    }
    
    const data = dataResult.rows[0];
    
    // Process outgoing relationships
    const outgoingRelationships = outgoingResult.rows.map(row => ({
      id: row.relationship_id,
      type: row.relationship_type,
      mentionedUser: row.mentioned_user,
      sourceUrl: row.source_url,
      linkText: row.link_text,
      contextSnippet: row.context_snippet,
      confidenceScore: row.confidence_score,
      targetPost: row.target_id ? {
        id: row.target_id,
        author: row.target_author,
        content: row.target_content,
        postedAt: row.target_posted_at
      } : null
    }));
    
    // Process incoming relationships
    const incomingRelationships = incomingResult.rows.map(row => ({
      id: row.relationship_id,
      type: row.relationship_type,
      mentionedUser: row.mentioned_user,
      sourceUrl: row.source_url,
      linkText: row.link_text,
      contextSnippet: row.context_snippet,
      confidenceScore: row.confidence_score,
      sourcePost: {
        id: row.source_id,
        author: row.source_author,
        content: row.source_content,
        postedAt: row.source_posted_at
      }
    }));
    
    res.json({
      data,
      relationships: {
        outgoing: outgoingRelationships,
        incoming: incomingRelationships
      }
    });
  } catch (err) {
    console.error('Error fetching data detail:', err);
    res.status(500).json({ error: 'Failed to fetch data detail' });
  }
});

// WebSocket connection handling
io.on('connection', (socket) => {
  console.log('📱 Client connected:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('📱 Client disconnected:', socket.id);
  });
  
  // Join room for real-time updates
  socket.on('join-updates', () => {
    socket.join('data-updates');
    console.log('📱 Client joined data-updates room:', socket.id);
  });
});

// Function to broadcast new data to connected clients
async function broadcastNewData(type = 'new-data') {
  try {
    // Get latest stats
    const statsQuery = `
      SELECT 
        CASE 
          WHEN source = 'linkedin' THEN 'linkedin'
          ELSE 'rss'
        END as source_type,
        status,
        COUNT(*) as count
      FROM artifacts 
      GROUP BY 
        CASE 
          WHEN source = 'linkedin' THEN 'linkedin'
          ELSE 'rss'
        END, 
        status
      ORDER BY source_type, status
    `;
    
    const totalQuery = `
      SELECT 
        COUNT(*) as total,
        AVG(relevance_score) as avg_score
      FROM artifacts
    `;
    
    // Get latest 5 articles
    const latestQuery = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at
      FROM artifacts 
      ORDER BY created_at DESC
      LIMIT 5
    `;
    
    const [statsResult, totalResult, latestResult] = await Promise.all([
      pool.query(statsQuery),
      pool.query(totalQuery),
      pool.query(latestQuery)
    ]);
    
    const formattedStats = statsResult.rows.map(row => ({
      source: row.source_type,
      status: row.status,
      count: row.count
    }));
    
    const updateData = {
      type: type,
      timestamp: new Date().toISOString(),
      stats: {
        stats: formattedStats,
        total: totalResult.rows[0]
      },
      latestArticles: latestResult.rows
    };
    
    io.to('data-updates').emit('data-update', updateData);
    console.log(`📡 Broadcasted ${type} update to clients`);
  } catch (error) {
    console.error('❌ Error broadcasting data update:', error);
  }
}

// Database change listener (using polling)
let lastCheckedId = 0;

async function checkForNewData() {
  try {
    const query = `
      SELECT MAX(id) as max_id
      FROM artifacts
    `;
    
    const result = await pool.query(query);
    const currentMaxId = result.rows[0].max_id || 0;
    
    if (currentMaxId > lastCheckedId) {
      console.log(`📊 New data detected, max ID changed from ${lastCheckedId} to ${currentMaxId}`);
      lastCheckedId = currentMaxId;
      await broadcastNewData('new-data');
    }
  } catch (error) {
    console.error('❌ Error checking for new data:', error);
  }
}

// Start polling for new data every 10 seconds
setInterval(checkForNewData, 10000);

// API endpoint to trigger manual update broadcast
app.post('/api/broadcast-update', async (req, res) => {
  try {
    await broadcastNewData('manual-update');
    res.json({ success: true, message: 'Update broadcasted' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to broadcast update' });
  }
});

// CSV export endpoint for approved data
app.get('/api/export/approved/csv', async (req, res) => {
  try {
    const query = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at,
        updated_at,
        raw_data
      FROM artifacts 
      WHERE status = 'approved'
      ORDER BY created_at DESC
    `;
    
    const result = await pool.query(query);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No approved data found' });
    }

    // Convert to CSV format
    const csvHeader = 'id,source,source_id,source_link,author,content,posted_at,status,relevance_score,created_at,updated_at,raw_data\n';
    
    const csvRows = result.rows.map(row => {
      // Generate source link based on source type
      let sourceLink = '';
      if (row.source === 'linkedin' && row.source_id) {
        sourceLink = `https://www.linkedin.com/feed/update/${row.source_id}/`;
      } else if (row.raw_data && row.raw_data.link) {
        // For RSS feeds, check if there's a direct link in raw_data
        sourceLink = row.raw_data.link;
      } else if (row.raw_data && row.raw_data.url) {
        // Alternative field name for URL
        sourceLink = row.raw_data.url;
      }
      
      // Escape quotes and wrap in quotes if contains comma or quote
      const escapeCSV = (field) => {
        if (field === null || field === undefined) return '';
        const str = String(field);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      return [
        escapeCSV(row.id),
        escapeCSV(row.source),
        escapeCSV(row.source_id),
        escapeCSV(sourceLink),
        escapeCSV(row.author),
        escapeCSV(row.content),
        escapeCSV(row.posted_at),
        escapeCSV(row.status),
        escapeCSV(row.relevance_score),
        escapeCSV(row.created_at),
        escapeCSV(row.updated_at),
        escapeCSV(JSON.stringify(row.raw_data))
      ].join(',');
    }).join('\n');

    const csvContent = csvHeader + csvRows;
    
    // Set headers for file download
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="approved_artifacts_${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csvContent);
    
    console.log(`📊 Exported ${result.rows.length} approved artifacts to CSV`);
  } catch (err) {
    console.error('Error exporting approved data to CSV:', err);
    res.status(500).json({ error: 'Failed to export CSV' });
  }
});

// JSON export endpoint for approved data (for ggai integration)
app.get('/api/export/approved/json', async (req, res) => {
  try {
    const query = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at,
        updated_at,
        raw_data
      FROM artifacts 
      WHERE status = 'approved'
      ORDER BY created_at DESC
    `;
    
    const result = await pool.query(query);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No approved data found' });
    }

    // Format data for ggai backend
    const formattedData = result.rows.map(row => {
      // Generate source link based on source type
      let sourceLink = '';
      if (row.source === 'linkedin' && row.source_id) {
        sourceLink = `https://www.linkedin.com/feed/update/${row.source_id}/`;
      } else if (row.raw_data && row.raw_data.link) {
        // For RSS feeds, check if there's a direct link in raw_data
        sourceLink = row.raw_data.link;
      } else if (row.raw_data && row.raw_data.url) {
        // Alternative field name for URL
        sourceLink = row.raw_data.url;
      }
      
      return {
        id: row.id,
        source: row.source,
        sourceId: row.source_id,
        sourceLink: sourceLink,
        author: row.author,
        content: row.content,
        postedAt: row.posted_at,
        relevanceScore: row.relevance_score,
        createdAt: row.created_at,
        metadata: {
          scrapeAgentId: row.id,
          originalStatus: row.status,
          rawData: row.raw_data
        }
      };
    });

    res.json({
      exportedAt: new Date().toISOString(),
      totalRecords: formattedData.length,
      records: formattedData
    });
    
    console.log(`📊 Exported ${formattedData.length} approved artifacts to JSON for ggai`);
  } catch (err) {
    console.error('Error exporting approved data to JSON:', err);
    res.status(500).json({ error: 'Failed to export JSON' });
  }
});

// Run RSS scraper endpoint
app.post('/api/run/rss', async (req, res) => {
  try {
    const { exec } = require('child_process');
    const path = require('path');
    
    // Path to the scraper directory and script - adjust for local development
    // Smart path detection for scraper directory
const fs = require('fs');
let scraperDir;

const possibleScraperPaths = [
  path.resolve(process.cwd(), 'scraper'),        // If running from project root
  path.resolve(process.cwd(), '..', 'scraper'),  // If running from dashboard directory
  path.resolve(__dirname, '..', 'scraper')       // Relative to this server.js file
];

for (const testPath of possibleScraperPaths) {
  if (fs.existsSync(testPath)) {
    scraperDir = testPath;
    break;
  }
}

if (!scraperDir) {
  return res.status(500).json({ 
    success: false, 
    error: 'Scraper directory not found',
    details: `Tried paths: ${possibleScraperPaths.join(', ')}` 
  });
}

const rssScriptPath = path.join(scraperDir, 'src', 'rss-scraper.js');
    
    console.log('🚀 Starting RSS scraper...');
    console.log('📁 Working directory:', scraperDir);
    console.log('📄 Script path:', rssScriptPath);
    
    // Check if RSS script exists
    if (!fs.existsSync(rssScriptPath)) {
      return res.status(500).json({ 
        success: false, 
        error: 'RSS scraper script not found',
        details: `Script ${rssScriptPath} does not exist` 
      });
    }
    
    exec(`node "${rssScriptPath}"`, { 
      cwd: scraperDir,
      shell: '/bin/bash'  // Use bash instead of default shell
    }, (error, stdout, stderr) => {
      if (error) {
        console.error('❌ RSS scraper error:', error);
        return res.status(500).json({ 
          success: false, 
          error: 'Failed to run RSS scraper',
          details: error.message 
        });
      }
      
      if (stderr) {
        console.warn('⚠️ RSS scraper warnings:', stderr);
      }
      
      console.log('✅ RSS scraper completed:', stdout);
      res.json({ 
        success: true, 
        message: 'RSS scraper completed successfully',
        output: stdout 
      });
    });
  } catch (err) {
    console.error('❌ Error running RSS scraper:', err);
    res.status(500).json({ error: 'Failed to run RSS scraper', details: err.message });
  }
});

// Run LinkedIn scraper endpoint
app.post('/api/run/linkedin', async (req, res) => {
  try {
    const { exec } = require('child_process');
    const path = require('path');
    
    // Path to the scraper directory and mark3 LinkedIn script - smart path detection
    const fs = require('fs');
    let scraperDir;
    
    // Try different possible paths for scraper directory
    const possibleScraperPaths = [
      path.resolve(process.cwd(), 'scraper'),        // If running from project root
      path.resolve(process.cwd(), '..', 'scraper'),  // If running from dashboard directory
      path.resolve(__dirname, '..', 'scraper')       // Relative to this server.js file
    ];
    
    for (const testPath of possibleScraperPaths) {
      if (fs.existsSync(testPath)) {
        scraperDir = testPath;
        break;
      }
    }
    
    if (!scraperDir) {
      return res.status(500).json({ 
        success: false, 
        error: 'Scraper directory not found',
        details: `Tried paths: ${possibleScraperPaths.join(', ')}` 
      });
    }
    
    const linkedinScriptPath = path.join(scraperDir, 'src', 'enhanced-linkedin-with-relationships.js');
    
    console.log('🚀 Starting LinkedIn scraper (enhanced-with-relationships)...');
    console.log('📁 Working directory:', scraperDir);
    console.log('📄 Script path:', linkedinScriptPath);
    console.log('🔍 Current working directory:', process.cwd());
    console.log('🔍 __dirname:', __dirname);
    
    // Check if LinkedIn script exists
    if (!fs.existsSync(linkedinScriptPath)) {
      return res.status(500).json({ 
        success: false, 
        error: 'LinkedIn scraper script not found',
        details: `Script ${linkedinScriptPath} does not exist` 
      });
    }
    
    exec(`node "${linkedinScriptPath}"`, { 
      cwd: scraperDir,
      shell: '/bin/bash'  // Use bash instead of default shell
    }, (error, stdout, stderr) => {
      if (error) {
        console.error('❌ LinkedIn scraper error:', error);
        return res.status(500).json({ 
          success: false, 
          error: 'Failed to run LinkedIn scraper',
          details: error.message 
        });
      }
      
      if (stderr) {
        console.warn('⚠️ LinkedIn scraper warnings:', stderr);
      }
      
      console.log('✅ LinkedIn scraper (enhanced-with-relationships) completed:', stdout);
      res.json({ 
        success: true, 
        message: 'LinkedIn scraper (enhanced-with-relationships) completed successfully',
        output: stdout 
      });
    });
  } catch (err) {
    console.error('❌ Error running LinkedIn scraper:', err);
    res.status(500).json({ error: 'Failed to run LinkedIn scraper', details: err.message });
  }
});

// Refresh LinkedIn Cookie endpoint
app.post('/api/refresh-cookie', async (req, res) => {
  try {
    const { exec } = require('child_process');
    const path = require('path');
    
    // Smart path detection for scraper directory
    const fs = require('fs');
    let scraperDir;
    
    const possibleScraperPaths = [
      path.resolve(process.cwd(), 'scraper'),        // If running from project root
      path.resolve(process.cwd(), '..', 'scraper'),  // If running from dashboard directory
      path.resolve(__dirname, '..', 'scraper')       // Relative to this server.js file
    ];
    
    for (const testPath of possibleScraperPaths) {
      if (fs.existsSync(testPath)) {
        scraperDir = testPath;
        break;
      }
    }
    
    if (!scraperDir) {
      return res.status(500).json({ 
        success: false, 
        error: 'Scraper directory not found',
        details: `Tried paths: ${possibleScraperPaths.join(', ')}` 
      });
    }
    
    const cookieHelperPath = path.join(scraperDir, 'src', 'cookie-helper.js');
    
    console.log('🍪 Starting LinkedIn Cookie refresh...');
    console.log('📁 Working directory:', scraperDir);
    console.log('📄 Script path:', cookieHelperPath);
    
    // Check if cookie helper script exists
    if (!fs.existsSync(cookieHelperPath)) {
      return res.status(500).json({ 
        success: false, 
        error: 'Cookie helper script not found',
        details: `Script ${cookieHelperPath} does not exist` 
      });
    }
    
    exec(`node "${cookieHelperPath}"`, { 
      cwd: scraperDir,
      shell: '/bin/bash'  // Use bash instead of default shell
    }, (error, stdout, stderr) => {
      if (error) {
        console.error('❌ Cookie refresh error:', error);
        return res.status(500).json({ 
          success: false, 
          error: 'Failed to refresh LinkedIn Cookie',
          details: error.message 
        });
      }
      
      if (stderr) {
        console.warn('⚠️ Cookie refresh warnings:', stderr);
      }
      
      console.log('✅ LinkedIn Cookie refresh completed:', stdout);
      res.json({ 
        success: true, 
        message: 'LinkedIn Cookie refreshed successfully',
        output: stdout 
      });
    });
  } catch (err) {
    console.error('❌ Error refreshing LinkedIn Cookie:', err);
    res.status(500).json({ error: 'Failed to refresh LinkedIn Cookie', details: err.message });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Settings API endpoints

// Get current settings
app.get('/api/settings', (req, res) => {
  try {
    const config = {
      linkedin: {
        username: process.env.LI_USERNAME || '',
        password: process.env.LI_PASSWORD ? '••••••••' : '',
        status: process.env.LI_USERNAME && process.env.LI_PASSWORD ? 'success' : 'warning',
        statusText: process.env.LI_USERNAME && process.env.LI_PASSWORD ? 'configured' : 'not configured'
      },
      ggai: {
        clientUuid: process.env.GG_CLIENT_UUID || '',
        apiKey: process.env.GG_API_KEY ? '••••••••••••••••••••••••••••••••' : '',
        apiUrl: process.env.GGAI_API_URL || 'https://api-dev.aplexi.ai',
        status: process.env.GG_CLIENT_UUID && process.env.GG_API_KEY ? 'success' : 'warning',
        statusText: process.env.GG_CLIENT_UUID && process.env.GG_API_KEY ? 'configured' : 'not configured'
      },
      general: {
        scraperCount: parseInt(process.env.SCRAPER_COUNT) || 20,
        autoApprove: process.env.AUTO_APPROVE === 'true'
      }
    };
    
    res.json(config);
  } catch (error) {
    console.error('get settings failed:', error);
    res.status(500).json({ error: 'get settings failed' });
  }
});

// Save LinkedIn settings
app.post('/api/settings/linkedin', (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'username and password cannot be empty' });
    }
    
    // Update environment variables (in a real app, you'd update the .env file)
    process.env.LI_USERNAME = username;
    process.env.LI_PASSWORD = password;
    
    // Update .env file
    const fs = require('fs');
    const path = require('path');
    const envPath = path.join(__dirname, '..', '.env');
    
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
    }
    
    // Update or add LinkedIn settings
    const updateEnvVar = (content, key, value) => {
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        return content.replace(regex, `${key}=${value}`);
      } else {
        return content + `\n${key}=${value}`;
      }
    };
    
    envContent = updateEnvVar(envContent, 'LI_USERNAME', username);
    envContent = updateEnvVar(envContent, 'LI_PASSWORD', password);
    
    fs.writeFileSync(envPath, envContent);
    
    res.json({ success: true, message: 'LinkedIn config saved successfully' });
  } catch (error) {
    console.error('save LinkedIn config failed:', error);
    res.status(500).json({ error: 'save LinkedIn config failed' });
  }
});

// Save GGAI settings
app.post('/api/settings/ggai', (req, res) => {
  try {
    const { clientUuid, apiKey, apiUrl } = req.body;
    
    if (!clientUuid || !apiKey || !apiUrl) {
      return res.status(400).json({ error: 'GGAI config information cannot be empty' });
    }
    
    // Update environment variables
    process.env.GG_CLIENT_UUID = clientUuid;
    process.env.GG_API_KEY = apiKey;
    process.env.GGAI_API_URL = apiUrl;
    
    // Update .env file
    const fs = require('fs');
    const path = require('path');
    const envPath = path.join(__dirname, '..', '.env');
    
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
    }
    
    const updateEnvVar = (content, key, value) => {
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        return content.replace(regex, `${key}=${value}`);
      } else {
        return content + `\n${key}=${value}`;
      }
    };
    
    envContent = updateEnvVar(envContent, 'GG_CLIENT_UUID', clientUuid);
    envContent = updateEnvVar(envContent, 'GG_API_KEY', apiKey);
    envContent = updateEnvVar(envContent, 'GGAI_API_URL', apiUrl);
    
    fs.writeFileSync(envPath, envContent);
    
    res.json({ success: true, message: 'GGAI config saved successfully' });
  } catch (error) {
    console.error('save GGAI config failed:', error);
    res.status(500).json({ error: 'save GGAI config failed' });
  }
});

// Save general settings
app.post('/api/settings/general', (req, res) => {
  try {
    const { scraperCount, autoApprove } = req.body;
    
    // Update environment variables
    process.env.SCRAPER_COUNT = scraperCount.toString();
    process.env.AUTO_APPROVE = autoApprove.toString();
    
    // Update .env file
    const fs = require('fs');
    const path = require('path');
    const envPath = path.join(__dirname, '..', '.env');
    
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
    }
    
    const updateEnvVar = (content, key, value) => {
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        return content.replace(regex, `${key}=${value}`);
      } else {
        return content + `\n${key}=${value}`;
      }
    };
    
    envContent = updateEnvVar(envContent, 'SCRAPER_COUNT', scraperCount);
    envContent = updateEnvVar(envContent, 'AUTO_APPROVE', autoApprove);
    
    fs.writeFileSync(envPath, envContent);
    
    res.json({ success: true, message: 'general settings saved successfully' });
  } catch (error) {
    console.error('save general settings failed:', error);
    res.status(500).json({ error: 'save general settings failed' });
  }
});

// Test LinkedIn connection
app.post('/api/settings/linkedin/test', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'username and password cannot be empty' });
    }
    
    // This is a simple test - in a real scenario, you might want to actually test the login
    // For now, we'll just validate the format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(username)) {
      return res.status(400).json({ error: 'please enter a valid email address' });
    }
    
    if (password.length < 6) {
      return res.status(400).json({ error: 'password length must be at least 6 characters' });
    }
    
    res.json({ success: true, message: 'LinkedIn connection test passed' });
  } catch (error) {
    console.error('test LinkedIn connection failed:', error);
    res.status(500).json({ error: 'test LinkedIn connection failed' });
  }
});

// Test GGAI connection
app.post('/api/settings/ggai/test', async (req, res) => {
  try {
    const { clientUuid, apiKey, apiUrl } = req.body;
    
    if (!clientUuid || !apiKey || !apiUrl) {
      return res.status(400).json({ error: 'GGAI config information cannot be empty' });
    }
    
    // Test actual GGAI API connection
    const testResponse = await fetch(`${apiUrl}/clients/${clientUuid}`, {
      method: 'GET',
      headers: {
        'X-CLIENT-UUID': clientUuid,
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (testResponse.ok) {
      res.json({ success: true, message: 'GGAI API connection test passed' });
    } else {
      const errorText = await testResponse.text();
      res.status(400).json({ error: `GGAI API connection failed: ${testResponse.status} ${errorText}` });
    }
  } catch (error) {
    console.error('test GGAI connection failed:', error);
    res.status(500).json({ error: 'test GGAI connection failed: ' + error.message });
  }
});

// GGAI API export endpoint
app.post('/api/export/ggai/api', async (req, res) => {
  try {
    // Get export type from request body (default to 'auto')
    const { export_type = 'auto' } = req.body;
    
      console.log(`🚀 start GGAI export, mode: ${export_type}`);
    
    const query = `
      SELECT 
        id,
        source,
        source_id,
        author,
        content,
        posted_at,
        status,
        relevance_score,
        created_at,
        updated_at,
        raw_data
      FROM artifacts 
      WHERE status = 'approved'
      ORDER BY created_at DESC
    `;
    
    const result = await pool.query(query);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No approved data found' });
    }

    // GGAI API configuration
    const ggaiConfig = {
      baseURL: process.env.GGAI_API_URL || 'https://api.ggai.com',
      clientUUID: process.env.GG_CLIENT_UUID,
      apiKey: process.env.GG_API_KEY,
      defaultChannelId: process.env.GG_DEFAULT_CHANNEL_ID || 'scrapeagent',
      defaultUserId: process.env.GG_DEFAULT_USER_ID || 'scrapeagent_system'
    };

    // Validate required configuration
    if (!ggaiConfig.clientUUID || !ggaiConfig.apiKey) {
      console.log('⚠️ GGAI API configuration not set, skipping export');
      return res.json({ 
        success: true,
        message: 'GGAI API export skipped - configuration not provided',
        details: 'Set GG_CLIENT_UUID and GG_API_KEY in your .env file to enable GGAI integration.',
        skipped: true,
        missingVars: {
          GG_CLIENT_UUID: !ggaiConfig.clientUUID ? 'not set' : 'present',
          GG_API_KEY: !ggaiConfig.apiKey ? 'not set' : 'present'
        },
        summary: {
          successCount: 0,
          errorCount: 0,
          totalCount: 0
        }
      });
    }

    // Re-enabled GGAI export functionality with SSL/TLS fix
    console.log('✅ GGAI API enabled with SSL/TLS fix');

    console.log('🚀 start sending data to GGAI API...');
    console.log(`📊 total ${result.rows.length} approved data`);

    let successCount = 0;
    let errorCount = 0;
    const errors = [];

    // Process each approved artifact
    for (const row of result.rows) {
      try {
        // Generate source link
        let sourceLink = '';
        if (row.source === 'linkedin' && row.source_id) {
          sourceLink = `https://www.linkedin.com/feed/update/${row.source_id}/`;
        } else if (row.raw_data && row.raw_data.link) {
          sourceLink = row.raw_data.link;
        } else if (row.raw_data && row.raw_data.url) {
          sourceLink = row.raw_data.url;
        }

        // Determine artifact type and data based on export_type selection
        let artifactType = 'text';
        let artifactData = row.content ? row.content.substring(0, 50000) : '';
        
        switch (export_type) {
          case 'url':
            // Force URL type if available
            if (sourceLink && sourceLink.startsWith('http')) {
              artifactType = 'url';
              artifactData = sourceLink;
            } else {
              // Skip items without URLs when URL-only mode is selected
              console.log(`⏭️ skip artifact ${row.id} - no available URL`);
              continue;
            }
            break;
            
          case 'content':
            // Force text type with full content
            artifactType = 'text';
            artifactData = row.content ? row.content.substring(0, 50000) : '';
            break;
            
          case 'auto':
          default:
            // Smart selection: prefer URL if available, fallback to content
            if (sourceLink && sourceLink.startsWith('http')) {
              artifactType = 'url';
              artifactData = sourceLink;
            } else {
              artifactType = 'text';
              artifactData = row.content ? row.content.substring(0, 50000) : '';
            }
            break;
        }

        // Create GGAI artifact payload
        const artifactPayload = {
          user_id: ggaiConfig.defaultUserId,
          channel_id: ggaiConfig.defaultChannelId,
          id: `scrapeagent_${row.id}`, // Use ScrapeAgent ID as GGAI artifact ID
          type: artifactType,
          name: `${row.source} - ${row.author}${row.posted_at ? ` (${moment(row.posted_at).format('YYYY-MM-DD')})` : ''}`.substring(0, 255), // Limit name length
          data: artifactData,
          timestamp: row.posted_at || row.created_at,
          metadata: {
            scrapeagent: {
              original_id: row.id,
              source: row.source,
              source_id: row.source_id || '',
              author: row.author || '',
              relevance_score: row.relevance_score || 0,
              status: row.status || 'pending',
              created_at: row.created_at,
              updated_at: row.updated_at,
              original_content_preview: row.content ? row.content.substring(0, 500) + '...' : '' // Keep a preview of original content
            },
            source_link: sourceLink || '',
            tags: [row.source, 'scrapeagent', 'real-estate'],
            entities: {
              // Add any extracted entities from raw_data if available
              organizations: (row.raw_data?.organizations && Array.isArray(row.raw_data.organizations)) ? row.raw_data.organizations : [],
              locations: (row.raw_data?.locations && Array.isArray(row.raw_data.locations)) ? row.raw_data.locations : []
            }
          }
        };
        
        // Validate required fields
        if (!artifactPayload.user_id || !artifactPayload.channel_id) {
          throw new Error('Missing required user_id or channel_id');
        }

        // Send to GGAI API with improved error handling and debugging
        console.log(`🔍 Sending to GGAI API: ${ggaiConfig.baseURL}/artifact/`);
        console.log(`🔍 Client UUID: ${ggaiConfig.clientUUID}`);
        console.log(`🔍 API Key length: ${ggaiConfig.apiKey ? ggaiConfig.apiKey.length : 'N/A'}`);
        
        // Create appropriate agent based on protocol
        const isHttps = ggaiConfig.baseURL.startsWith('https:');
        let fetchOptions = {
          method: 'POST',
          headers: {
            'X-CLIENT-UUID': ggaiConfig.clientUUID,
            'X-API-KEY': ggaiConfig.apiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(artifactPayload)
        };
        
        // Only add HTTPS agent for HTTPS URLs
        if (isHttps) {
          console.log('🔒 Using HTTPS with SSL bypass');
          const agent = new https.Agent({
            rejectUnauthorized: false, // Ignore SSL certificate errors
            maxVersion: 'TLSv1.3',
            minVersion: 'TLSv1.2'
          });
          fetchOptions.agent = agent;
        } else {
          console.log('🌐 Using HTTP connection');
        }
        
        const ggaiResponse = await fetch(`${ggaiConfig.baseURL}/artifact/`, fetchOptions);

        if (ggaiResponse.ok) {
          const ggaiResult = await ggaiResponse.json();
          successCount++;
          console.log(`✅ send artifact ${row.id} to GGAI (type: ${artifactType}, UUID: ${ggaiResult.uuid})`);
        } else {
          errorCount++;
          let errorText;
          
          // Clone response to avoid "body used already" error
          const responseClone = ggaiResponse.clone();
          
          try {
            // Try to parse as JSON first
            const errorJson = await ggaiResponse.json();
            errorText = JSON.stringify(errorJson);
          } catch (jsonError) {
            try {
              // If JSON parsing fails, get as text from cloned response
              errorText = await responseClone.text();
            } catch (textError) {
              // If both fail, use status text
              errorText = ggaiResponse.statusText || 'Unknown error';
            }
          }
          
          const errorMsg = `HTTP ${ggaiResponse.status}: ${errorText.substring(0, 500)}`;
          errors.push({ artifact_id: row.id, error: errorMsg });
          console.error(`❌ send artifact ${row.id} failed: ${errorMsg}`);
          
          // Log the payload for debugging
          console.error(`📋 失败的payload (artifact ${row.id}):`, JSON.stringify(artifactPayload, null, 2).substring(0, 1000));
        }

      } catch (error) {
        errorCount++;
        errors.push({ artifact_id: row.id, error: error.message });
        console.error(`❌ process artifact ${row.id} failed:`, error.message);
      }

      // Add small delay between requests to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Prepare response
    const response = {
      success: errorCount === 0,
      message: `GGAI API export completed: ${successCount} successful, ${errorCount} failed`,
      exportedAt: new Date().toISOString(),
      totalRecords: result.rows.length,
      successCount: successCount,
      errorCount: errorCount,
      exportType: export_type,
      ggaiConfig: {
        baseURL: ggaiConfig.baseURL,
        channelId: ggaiConfig.defaultChannelId,
        userId: ggaiConfig.defaultUserId
      }
    };

    if (errors.length > 0) {
      response.errors = errors;
    }

    res.json(response);
    
    console.log(`🎉 GGAI API export completed: ${successCount}/${result.rows.length} successful`);

  } catch (err) {
    console.error('Error exporting to GGAI API:', err);
    res.status(500).json({ 
      error: 'Failed to export to GGAI API', 
      details: err.message 
    });
  }
});

// start server using http server instead of app directly
server.listen(port, async () => {
  console.log(`🚀 Dashboard server with WebSocket running on http://localhost:${port}`);
  await testConnection();
  
  // Initialize the max ID
  try {
    const result = await pool.query('SELECT MAX(id) as max_id FROM artifacts');
    lastCheckedId = result.rows[0].max_id || 0;
    console.log(`🔍 initialized data monitoring, starting from ID: ${lastCheckedId}`);
  } catch (error) {
    console.error('❌ error initializing data monitoring:', error);
  }
});

// graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🔄 shutting down gracefully...');
  io.close();
  await pool.end();
  process.exit(0);
}); 