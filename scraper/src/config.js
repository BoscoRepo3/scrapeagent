const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const dotenv = require('dotenv');

// Correctly load environment variables - need to specify the correct path
const envPath = path.resolve(__dirname, '..', '..', '.env');
console.log('🔍 Loading .env from:', envPath);
console.log('🔍 .env file exists:', fs.existsSync(envPath));

// Try multiple possible .env locations
const possibleEnvPaths = [
  envPath,                                              // Standard: scraper/src/../../.env
  path.resolve(__dirname, '..', '.env'),                // One level up: scraper/.env
  path.resolve(process.cwd(), '.env'),                  // Current working directory
  '/app/.env',                                          // Railway deployment environment
  path.resolve(__dirname, '..', '..', 'scrapeagent-main', '.env')  // Alternative path
];

let envLoaded = false;
for (const testPath of possibleEnvPaths) {
  if (fs.existsSync(testPath)) {
    console.log('✅ Found .env file at:', testPath);
    dotenv.config({ path: testPath });
    envLoaded = true;
    break;
  }
}

if (!envLoaded) {
  console.warn('⚠️ No .env file found, using system environment variables');
  dotenv.config(); // Load from system environment
}

// Load selector configuration
const selectorsPath = path.join(__dirname, '..', '..', 'config', 'selectors.yml');
const selectorsFile = fs.readFileSync(selectorsPath, 'utf8');
const selectors = YAML.parse(selectorsFile);

// Load LinkedIn cookie from file if environment variable is not set
let linkedinCookie = process.env.LI_COOKIE_DEV;
if (!linkedinCookie) {
  try {
    const cookiePath = path.join(__dirname, '..', 'linkedin-cookie.env');
    if (fs.existsSync(cookiePath)) {
      const cookieFile = fs.readFileSync(cookiePath, 'utf8');
      const cookieMatch = cookieFile.match(/LI_COOKIE_DEV=(.+)/);
      if (cookieMatch) {
        linkedinCookie = cookieMatch[1];
        console.log('🍪 load LinkedIn cookie from file');
      }
    }
  } catch (error) {
    console.warn('⚠️ cannot load cookie from file:', error.message);  
  }
}

// LinkedIn configuration
const linkedinConfig = {
  username: process.env.LI_USERNAME || process.env.LINKEDIN_USERNAME,
  password: process.env.LI_PASSWORD || process.env.LINKEDIN_PASSWORD,
  cookie: linkedinCookie, // load from environment variable or file
  selectors: selectors.linkedin
};

// Database configuration
const dbConfig = {
  connectionString: process.env.DATABASE_URL
};

// RSS configuration
const rssConfig = {
  feeds: [
    {
      name: 'dailyhive',
      url: 'https://dailyhive.com/feed/vancouver',
      description: 'Daily Hive Vancouver - General news, need to filter real estate content'
    },
    {
      name: 'storeys',
      url: 'https://storeys.com/feed/',
      description: 'Storeys - Canada real estate professional website' 
    },
    {
      name: 'connectcre_pacific',
      url: 'https://www.connectcre.ca/feed?story-market=pacific-canada',
      description: 'ConnectCRE Pacific Canada - Canada Pacific region commercial real estate'
    },
    {
      name: 'connectcre_ontario',
      url: 'https://www.connectcre.ca/feed?story-market=ontario',
      description: 'ConnectCRE Ontario - Ontario commercial real estate'
    }
  ],
  updateInterval: 1, // update interval (minutes) - 1 minute for testing
  maxArticlesPerFeed: 50 // max articles per feed
};

module.exports = {
  linkedinConfig,
  dbConfig,
  rssConfig,
  selectors
}; 