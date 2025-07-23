#!/bin/bash

# RSS 定期调度启动脚本
# RSS Scheduler Start Script

echo "🚀 Starting RSS Periodic Scheduler..."
echo "====================================="

# 检查是否在正确的目录
if [ ! -f "package.json" ]; then
    echo "❌ Error: Please run this script from the scraper directory"
    echo "Usage: cd scraper && ./scripts/start-rss-scheduler.sh"
    exit 1
fi

# 检查环境变量
if [ ! -f "../.env" ]; then
    echo "❌ Error: .env file not found in parent directory"
    echo "Please create .env file with required configuration"
    exit 1
fi

# 检查数据库连接
echo "🔍 Checking database connection..."
node -e "
const { Pool } = require('pg');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function testDB() {
  try {
    const client = await pool.connect();
    console.log('✅ Database connection successful');
    client.release();
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Database connection failed:', err.message);
    process.exit(1);
  }
}

testDB();
" || {
    echo "❌ Database connection failed. Please check your configuration."
    exit 1
}

# 显示配置信息
echo ""
echo "📋 Configuration:"
echo "  - RSS Feeds: $(node -e "
const config = require('./src/config.js');
console.log(config.rssConfig.feeds.length);
")"
echo "  - Update Interval: $(node -e "
const config = require('./src/config.js');
console.log(config.rssConfig.updateInterval + ' minutes');
")"

echo ""
echo "⚡ Starting RSS scheduler in 3 seconds..."
sleep 3

# 启动RSS调度器
echo "🏃‍♂️ Running RSS scheduler..."
echo "Press Ctrl+C to stop the scheduler"
echo ""

# 使用npm script启动
npm run scrape:rss:scheduled 