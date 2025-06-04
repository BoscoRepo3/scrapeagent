const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const dotenv = require('dotenv');

// Correctly load environment variables - need to specify the correct path
const envPath = path.resolve(__dirname, '..', '..', '.env');
dotenv.config({ path: envPath });

// Load selector configuration
const selectorsPath = path.join(__dirname, '..', '..', 'config', 'selectors.yml');
const selectorsFile = fs.readFileSync(selectorsPath, 'utf8');
const selectors = YAML.parse(selectorsFile);

// LinkedIn configuration
const linkedinConfig = {
  username: process.env.LINKEDIN_USERNAME,
  password: process.env.LINKEDIN_PASSWORD,
  cookie: process.env.LI_COOKIE_DEV, // Optional, if you have a cookie, you can use it directly
  selectors: selectors.linkedin
};

// Database configuration
const dbConfig = {
  connectionString: process.env.DATABASE_URL
};

module.exports = {
  linkedinConfig,
  dbConfig,
  selectors
}; 