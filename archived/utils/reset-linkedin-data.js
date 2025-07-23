const { Pool } = require('pg');
const { spawn } = require('child_process');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

// Database configuration
const pool = new Pool({
    connectionString: process.env.DATABASE_URL || 'postgresql://scrapeagent:scrapeagent123@localhost:5433/scrapeagent'
});

async function resetLinkedInData() {
    console.log('🧹 Starting LinkedIn data reset...');
    
    try {
        // 1. Delete relationships first (foreign key constraints)
        console.log('📊 Deleting LinkedIn post relationships...');
        const deleteRelationshipsResult = await pool.query(`
            DELETE FROM post_relationships 
            WHERE source_post_id IN (
                SELECT id FROM artifacts WHERE source LIKE '%linkedin%'
            ) OR target_post_id IN (
                SELECT id FROM artifacts WHERE source LIKE '%linkedin%'
            )
        `);
        console.log(`✅ Deleted ${deleteRelationshipsResult.rowCount} relationships`);
        
        // 2. Delete LinkedIn posts
        console.log('📝 Deleting LinkedIn posts...');
        const deletePostsResult = await pool.query(`
            DELETE FROM artifacts WHERE source LIKE '%linkedin%'
        `);
        console.log(`✅ Deleted ${deletePostsResult.rowCount} LinkedIn posts`);
        
        // 3. Show current stats
        const statsResult = await pool.query(`
            SELECT 
                COUNT(*) as total_posts,
                COUNT(CASE WHEN source LIKE '%linkedin%' THEN 1 END) as linkedin_posts,
                (SELECT COUNT(*) FROM post_relationships) as total_relationships
            FROM artifacts
        `);
        
        const stats = statsResult.rows[0];
        console.log('📈 Current database stats:');
        console.log(`   Total posts: ${stats.total_posts}`);
        console.log(`   LinkedIn posts: ${stats.linkedin_posts}`);
        console.log(`   Total relationships: ${stats.total_relationships}`);
        
        console.log('\n🚀 Starting LinkedIn scraping with relationships...');
        
        // 4. Run the improved LinkedIn scraper
        const scraperPath = path.join(__dirname, 'improved-linkedin-with-relationships.js');
        const scraper = spawn('node', [scraperPath], {
            stdio: 'inherit',
            cwd: path.dirname(scraperPath)
        });
        
        scraper.on('close', (code) => {
            if (code === 0) {
                console.log('✅ LinkedIn scraping completed successfully!');
            } else {
                console.log(`❌ LinkedIn scraping failed with code ${code}`);
            }
            process.exit(code);
        });
        
        scraper.on('error', (error) => {
            console.error('❌ Failed to start scraper:', error);
            process.exit(1);
        });
        
    } catch (error) {
        console.error('❌ Error during reset:', error);
        process.exit(1);
    }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
    console.log('\n⏹️ Process interrupted');
    pool.end();
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n⏹️ Process terminated');
    pool.end();
    process.exit(0);
});

resetLinkedInData(); 