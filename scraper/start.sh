#!/bin/bash

# Wait for database to be ready
echo "Waiting for database to be ready..."
sleep 10

# Execute database initialization script
echo "Initializing database..."
psql "$DATABASE_URL" -f init.sql

# Run scraper program
echo "Starting LinkedIn scraper..."
node src/index.js linkedin 