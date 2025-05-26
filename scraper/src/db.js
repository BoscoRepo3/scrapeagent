const { Pool } = require('pg');
const { dbConfig } = require('./config');
const logger = require('./logger');

// Create database connection pool
const pool = new Pool({
  connectionString: dbConfig.connectionString
});

// Test database connection
async function testConnection() {
  try {
    const client = await pool.connect();
    logger.info('Database connection successful');
    client.release();
    return true;
  } catch (err) {
    logger.error('Database connection failed:', err);
    return false;
  }
}

// Save LinkedIn post
async function saveLinkedInPost(post) {
  const query = `
    INSERT INTO artifacts (
      source, 
      source_id, 
      author, 
      content, 
      posted_at, 
      raw_data, 
      status
    ) 
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (source, source_id) 
    DO UPDATE SET 
      author = $3, 
      content = $4, 
      posted_at = $5, 
      raw_data = $6,
      updated_at = NOW()
    RETURNING id
  `;

  const values = [
    'linkedin',
    post.id,
    post.author,
    post.content,
    post.timestamp,
    JSON.stringify(post),
    'pending'
  ];

  try {
    const result = await pool.query(query, values);
    logger.info(`LinkedIn post saved successfully, ID: ${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (err) {
    logger.error('LinkedIn post save failed:', err);
    throw err;
  }
}

// Save batch of LinkedIn posts
async function saveBatchLinkedInPosts(posts) {
  try {
    // Start transaction
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      const savedIds = [];
      for (const post of posts) {
        const id = await saveLinkedInPost(post);
        savedIds.push(id);
      }
      
      await client.query('COMMIT');
      logger.info(`Successfully saved ${posts.length} LinkedIn posts`);
      return savedIds;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    logger.error('Failed to save batch of LinkedIn posts:', err);
    throw err;
  }
}

module.exports = {
  pool,
  testConnection,
  saveLinkedInPost,
  saveBatchLinkedInPosts
}; 