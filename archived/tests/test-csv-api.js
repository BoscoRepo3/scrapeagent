const express = require('express');
const { Pool } = require('pg');
require('dotenv').config({ path: '../.env' });

const app = express();
const port = 3001;

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

// Test database connection
async function testConnection() {
  try {
    const result = await pool.query('SELECT NOW()');
    console.log('✅ Database connected successfully');
    return true;
  } catch (err) {
    console.error('❌ Database connection failed:', err);
    return false;
  }
}

// CSV export endpoint for approved data
app.get('/api/export/approved/csv', async (req, res) => {
  try {
    console.log('📊 CSV export request received...');
    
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
    console.log(`📋 Found ${result.rows.length} approved records`);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No approved data found' });
    }

    // Convert to CSV format
    const csvHeader = 'id,source,source_id,author,content,posted_at,status,relevance_score,created_at,updated_at,raw_data\n';
    
    const csvRows = result.rows.map(row => {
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
    
    console.log(`✅ Successfully exported ${result.rows.length} approved artifacts to CSV`);
  } catch (err) {
    console.error('❌ Error exporting approved data to CSV:', err);
    res.status(500).json({ error: 'Failed to export CSV' });
  }
});

// JSON export endpoint for approved data
app.get('/api/export/approved/json', async (req, res) => {
  try {
    console.log('📊 JSON export request received...');
    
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
    const formattedData = result.rows.map(row => ({
      id: row.id,
      source: row.source,
      sourceId: row.source_id,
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
    }));

    res.json({
      exportedAt: new Date().toISOString(),
      totalRecords: formattedData.length,
      records: formattedData
    });
    
    console.log(`✅ Successfully exported ${formattedData.length} approved artifacts to JSON for ggai`);
  } catch (err) {
    console.error('❌ Error exporting approved data to JSON:', err);
    res.status(500).json({ error: 'Failed to export JSON' });
  }
});

// Simple status endpoint
app.get('/api/status', async (req, res) => {
  try {
    const result = await pool.query('SELECT COUNT(*) as total, COUNT(CASE WHEN status = \'approved\' THEN 1 END) as approved FROM artifacts');
    res.json({
      status: 'ok',
      database: 'connected',
      artifacts: {
        total: parseInt(result.rows[0].total),
        approved: parseInt(result.rows[0].approved)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Database error', details: err.message });
  }
});

// Start server
async function startServer() {
  const dbConnected = await testConnection();
  if (!dbConnected) {
    console.error('❌ Cannot start server - database connection failed');
    process.exit(1);
  }
  
  app.listen(port, () => {
    console.log(`🚀 Test server running on http://localhost:${port}`);
    console.log('📋 Available endpoints:');
    console.log('  - GET /api/status - Check system status');
    console.log('  - GET /api/export/approved/csv - Export CSV');
    console.log('  - GET /api/export/approved/json - Export JSON for GGAI');
    console.log('\n🧪 Test commands:');
    console.log(`  curl http://localhost:${port}/api/status`);
    console.log(`  curl -o test.csv http://localhost:${port}/api/export/approved/csv`);
    console.log(`  curl http://localhost:${port}/api/export/approved/json`);
  });
}

startServer(); 