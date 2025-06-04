const { Pool } = require('pg');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

console.log('Environment variable check:');
console.log('DB_USER:', process.env.DB_USER);
console.log('DB_PASS:', process.env.DB_PASS ? '***' : 'Not set');
console.log('DB_NAME:', process.env.DB_NAME);
console.log('DATABASE_URL:', process.env.DATABASE_URL ? process.env.DATABASE_URL.replace(/:[^:]*@/, ':***@') : 'Not set');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function testConnection() {
  try {
    console.log('\nAttempting database connection...');
    const client = await pool.connect();
    console.log('✅ Database connection successful');
    
    const result = await client.query('SELECT current_user, current_database(), version()');
    console.log('✅ Query successful:', result.rows[0]);
    
    // Test tables
    const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'");
    console.log('✅ Available tables:', tables.rows.map(row => row.table_name));
    
    client.release();
    await pool.end();
    console.log('✅ Test completed');
  } catch (err) {
    console.error('❌ Database connection failed:', err.message);
    console.error('Detailed error:', err);
    process.exit(1);
  }
}

testConnection(); 