/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    domains: ['linkedin.com', 'media.licdn.com'],
  },
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  },
  // Vercel deployment optimization
  output: 'standalone',
}

module.exports = nextConfig 