#!/bin/bash

# ScrapeAgent Deployment Script
set -e

echo "🚀 Starting ScrapeAgent deployment..."

# Check if .env exists
if [ ! -f .env ]; then
    echo "❌ .env file not found! Please create it from .env.example"
    echo "   cp .env.example .env"
    echo "   Then edit .env with your configuration"
    exit 1
fi

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Stop existing containers
echo "🛑 Stopping existing containers..."
docker compose -f docker-compose.prod.yml down || true

# Build and start services
echo "🔨 Building and starting services..."
docker compose -f docker-compose.prod.yml up -d --build

# Wait for services to be healthy
echo "⏳ Waiting for services to be healthy..."
sleep 10

# Check if database is ready
echo "🔍 Checking database health..."
timeout 60 bash -c 'until docker compose -f docker-compose.prod.yml exec db pg_isready -U ${DB_USER:-scrapeagent} -d ${DB_NAME:-scrapeagent}; do sleep 2; done'

# Run database migrations
echo "📊 Running database migrations..."
if [ -d "dashboard/migrations" ]; then
    for migration in dashboard/migrations/*.sql; do
        if [ -f "$migration" ]; then
            echo "   Running $(basename $migration)..."
            docker compose -f docker-compose.prod.yml exec -T db psql -U ${DB_USER:-scrapeagent} -d ${DB_NAME:-scrapeagent} < "$migration" || echo "   Migration may have already been applied"
        fi
    done
fi

# Check if dashboard is healthy
echo "🔍 Checking dashboard health..."
timeout 60 bash -c 'until curl -f http://localhost:3001/api/health > /dev/null 2>&1; do sleep 2; done'

echo "✅ Deployment completed successfully!"
echo ""
echo "📊 Dashboard: http://localhost:3001"
echo "🗄️  Database: localhost:5432"
echo ""
echo "📋 Useful commands:"
echo "   View logs:    docker compose -f docker-compose.prod.yml logs -f"
echo "   Stop:         docker compose -f docker-compose.prod.yml down"
echo "   Restart:      docker compose -f docker-compose.prod.yml restart"
echo "" 