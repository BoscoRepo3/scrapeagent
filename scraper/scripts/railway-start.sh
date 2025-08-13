#!/bin/bash

echo "🚀 Starting LinkedIn scraper on Railway..."

# Set Railway-specific environment variables
export NODE_ENV=production
export RAILWAY_ENVIRONMENT=true
export BROWSER_HEADLESS=true

# Memory optimization for Railway
export NODE_OPTIONS="--max-old-space-size=1024 --gc-interval=100"

# Set stricter timeouts for Railway
export SCRAPER_TIMEOUT=120000
export PAGE_TIMEOUT=60000

# Wait for database to be ready (Railway PostgreSQL takes time to start)
if [ ! -z "$DATABASE_URL" ]; then
    echo "⏳ Waiting for database to be ready..."
    sleep 15
    
    # Try to connect to database
    node -e "
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    pool.query('SELECT NOW()', (err, res) => {
        if (err) {
            console.log('❌ Database connection failed:', err.message);
            process.exit(1);
        } else {
            console.log('✅ Database connected successfully');
        }
        pool.end();
    });
    "
fi

# Check if proxy is configured (recommended for Railway)
if [ "$PROXY_ENABLED" = "true" ]; then
    echo "✅ Proxy configuration detected"
else
    echo "⚠️  Warning: No proxy configured. LinkedIn may block Railway IPs."
    echo "   Consider setting PROXY_ENABLED=true with a residential proxy"
fi

# Start the LinkedIn scraper with error handling
echo "🔍 Starting LinkedIn scraper with Railway optimizations..."

# Run with timeout to prevent hanging
timeout 300s node src/mark3-linkedin-improved.js

# Check exit code
EXIT_CODE=$?
if [ $EXIT_CODE -eq 124 ]; then
    echo "❌ Scraper timed out after 5 minutes"
    exit 1
elif [ $EXIT_CODE -ne 0 ]; then
    echo "❌ Scraper failed with exit code: $EXIT_CODE"
    exit $EXIT_CODE
else
    echo "✅ Scraper completed successfully"
fi 