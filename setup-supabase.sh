#!/bin/bash

echo "🚀 Setting up Supabase for ScrapeAgent..."

# Check if .env exists
if [ ! -f .env ]; then
    echo "📋 Creating .env file from template..."
    cp .env.example .env
    echo "✅ .env file created. Please edit it with your Supabase credentials."
fi

# Start local Supabase development environment
echo "🔄 Starting local Supabase..."
npx supabase start

echo ""
echo "🎯 Next steps:"
echo "1. Go to https://supabase.com and create a new project"
echo "2. Copy your project URL and anon key to .env file:"
echo "   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co"
echo "   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key"
echo "   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key"
echo ""
echo "3. Run database migrations:"
echo "   npx supabase db push"
echo ""
echo "4. Generate TypeScript types:"
echo "   npm run db:generate"
echo ""
echo "📊 Local Supabase Studio: http://localhost:54323"
echo "🗄️  Local Database: postgresql://postgres:postgres@localhost:54322/postgres"
echo "" 