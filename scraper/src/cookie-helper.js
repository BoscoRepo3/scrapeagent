const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

// Correctly load .env file - need to specify the correct path
const dotenv = require('dotenv');
const envPath = path.resolve(__dirname, '..', '..', '.env');
dotenv.config({ path: envPath });

/**
 * LinkedIn Cookie retrieval tool
 * This script will use username and password to login LinkedIn, then save cookies for later use
 */
class LinkedInCookieHelper {
  constructor() {
    this.browser = null;
    this.context = null;
    this.page = null;
    
    // Check necessary environment variables
    this.validateEnvironment();
  }

  validateEnvironment() {
    const username = process.env.LINKEDIN_USERNAME;
    const password = process.env.LINKEDIN_PASSWORD;
    
    if (!username || !password) {
      logger.error('Missing necessary environment variables:');
      logger.error(`LINKEDIN_USERNAME: ${username ? 'set' : 'not set'}`);
      logger.error(`LINKEDIN_PASSWORD: ${password ? 'set' : 'not set'}`);
      logger.error(`Please check .env file configuration`);
      throw new Error('environment variable configuration is incomplete');
    }
    
    logger.info('Environment variables validated');
  }

  async init() {
    logger.info('Initializing browser...');
    
    // Detect if running in container environment (Railway, Docker, etc.)
    const isContainer = process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.DOCKER_ENV;
    const headless = isContainer || process.env.BROWSER_HEADLESS !== "false";
    
    logger.info(`🔍 Container environment: ${isContainer}, Headless mode: ${headless}`);
    
    // Proxy configuration for avoiding IP blocks
    const launchOptions = {
      headless: headless,
      devtools: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--single-process', // <- this is important for Railway/container environments
        '--disable-gpu'
      ]
    };
    
    // Add proxy configuration if enabled
    if (process.env.PROXY_ENABLED === 'true' && process.env.PROXY_SERVER) {
      logger.info(`🌐 Cookie helper using proxy: ${process.env.PROXY_SERVER}`);
      launchOptions.proxy = {
        server: process.env.PROXY_SERVER
      };
      
      // Add authentication if provided
      if (process.env.PROXY_USERNAME && process.env.PROXY_PASSWORD) {
        launchOptions.proxy.username = process.env.PROXY_USERNAME;
        launchOptions.proxy.password = process.env.PROXY_PASSWORD;
        logger.info("🔑 Cookie helper proxy authentication configured");
      }
    } else {
      logger.info("🌐 Cookie helper using direct connection (no proxy)");
    }
    
    this.browser = await chromium.launch(launchOptions);
    
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36',
      viewport: { width: 1280, height: 800 }
    });
    
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(30000);
  }

  async loginAndSaveCookies() {
    try {
      logger.info('Logging in LinkedIn to get cookies...');
      
      // Visit LinkedIn login page - Use more flexible waiting strategy
      logger.info('Visiting LinkedIn login page...');
      await this.page.goto('https://www.linkedin.com/login', { 
        waitUntil: 'domcontentloaded',
        timeout: 45000 
      });
      
      // Wait for page to stabilize
      await this.page.waitForTimeout(2000);
      
      // Get environment variables
      const username = process.env.LINKEDIN_USERNAME;
      const password = process.env.LINKEDIN_PASSWORD;
      
      logger.info(`Using username: ${username}`);
      
      // Wait for username input field to appear
      await this.page.waitForSelector('input#username', { timeout: 10000 });
      
      // Input username and password
      await this.page.fill('input#username', username);
      await this.page.fill('input#password', password);
      
      // Click login button
      logger.info('Clicking login button...');
      await this.page.click('button[type="submit"]');
      
      // Use more flexible waiting strategy
      try {
        // Wait for page to redirect, but use shorter timeout
        await this.page.waitForLoadState('domcontentloaded', { timeout: 15000 });
        logger.info('Page loaded');
      } catch (e) {
        logger.warn('Page load timeout, attempting to continue...');
      }
      
      // Wait for a while to stabilize the page
      await this.page.waitForTimeout(3000);
      
      // Check login status
      const currentUrl = this.page.url();
      logger.info(`Current page URL: ${currentUrl}`);
      
      if (currentUrl.includes('feed') || currentUrl.includes('checkpoint') || currentUrl.includes('linkedin.com/in/')) {
        logger.info('LinkedIn login successful');
      } else if (currentUrl.includes('challenge')) {
        logger.warn('Encountered security verification page, need to handle manually');
        logger.info('Please complete verification in the browser, then press Enter to continue...');
        await this.waitForUserInput();
      } else {
        logger.warn(`Redirected to unexpected page after login: ${currentUrl}`);
        // Give user time to manually handle any issues
        logger.info('If you encounter a captcha or security check, please complete it manually, then press Enter to continue...');
        await this.waitForUserInput();
      }

      // Wait for cookies to be set
      const cookies = await this.context.cookies();
      
      if (cookies.length === 0) {
        throw new Error('Unable to get any cookies, please check login status'); // Unable to get any cookies, please check login status
      }

      // Filter important LinkedIn cookies
      const importantCookies = cookies.filter(cookie => 
        ['li_at', 'JSESSIONID', 'li-oatml', 'lang', 'bcookie', 'bscookie'].includes(cookie.name)
      );
      
      logger.info(`Got ${importantCookies.length} important cookies, total ${cookies.length} cookies`);
      
      if (importantCookies.length === 0) {
        logger.warn('Unable to find critical LinkedIn authentication cookies, but will save all cookies'); // Unable to find critical LinkedIn authentication cookies, but will save all cookies
      }
      
      // Save cookies to file
      const cookieStr = JSON.stringify(cookies, null, 2);
      const cookieFilePath = path.join(__dirname, '..', 'cookies.json');
      fs.writeFileSync(cookieFilePath, cookieStr);
      
      // Output format for .env file
      const envCookieStr = JSON.stringify(cookies);
      
      logger.info(`Successfully got ${cookies.length} cookies`);
      logger.info(`Cookies saved to: ${cookieFilePath}`);
      logger.info('\n=== Please copy the following content to the LI_COOKIE_DEV field in the .env file ===');
      console.log(envCookieStr);
      logger.info('=== Copy completed ===\n');
      
      // Save simplified environment variable format
      const envFilePath = path.join(__dirname, '..', 'linkedin-cookie.env');
      fs.writeFileSync(envFilePath, `LI_COOKIE_DEV=${envCookieStr}`);
      logger.info(`Environment variable format saved to: ${envFilePath}`);
      
      // auto update main .env file - try multiple possible locations
      try {
        const possibleEnvPaths = [
          path.join(__dirname, '..', '..', '.env'),           // Standard: scraper/src/../../.env
          path.join(process.cwd(), '.env'),                   // Current working directory: .env
          path.resolve(process.cwd(), '.env'),                // Absolute current working directory
          path.join(__dirname, '..', '.env'),                 // One level up: scraper/.env
          '/app/.env'                                         // Railway container absolute path
        ];
        
        logger.info('🔍 Searching for .env file in multiple locations...');
        
        let mainEnvPath = null;
        for (const envPath of possibleEnvPaths) {
          logger.info(`🔍 Checking: ${envPath}`);
          if (fs.existsSync(envPath)) {
            mainEnvPath = envPath;
            logger.info(`✅ Found .env file at: ${envPath}`);
            break;
          }
        }
        
        if (mainEnvPath) {
          let envFileContent = fs.readFileSync(mainEnvPath, 'utf8');
          
          // find and replace LI_COOKIE_DEV line
          const cookieRegex = /^LI_COOKIE_DEV=.*$/m;
          const newCookieLine = `LI_COOKIE_DEV=${envCookieStr}`;
          
          if (cookieRegex.test(envFileContent)) {
            // replace existing cookie line
            envFileContent = envFileContent.replace(cookieRegex, newCookieLine);
            logger.info('🔄 Updated existing LI_COOKIE_DEV in .env file');
          } else {
            // add new cookie line
            envFileContent += `\n${newCookieLine}\n`;
            logger.info('➕ Added LI_COOKIE_DEV to .env file');
          }
          
          fs.writeFileSync(mainEnvPath, envFileContent);
          logger.info(`✅ Main .env file updated: ${mainEnvPath}`);
        } else {
          logger.warn('⚠️ Main .env file not found in any expected location, skipping auto-update');
          logger.info('📍 Searched locations:');
          possibleEnvPaths.forEach(envPath => {
            logger.info(`   - ${envPath}`);
          });
        }
      } catch (error) {
        logger.error('❌ Failed to update main .env file:', error.message);
      }
      
      return cookies;
      
    } catch (error) {
      logger.error('Failed to get cookies:', error);
      throw error;
    }
  }

  async waitForUserInput() {
    return new Promise((resolve) => {
      process.stdin.once('data', () => {
        resolve();
      });
    });
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Main function
async function main() {
  const helper = new LinkedInCookieHelper();
  
  try {
    await helper.init();
    await helper.loginAndSaveCookies();
    logger.info('Cookie retrieval completed!');
  } catch (error) {
    logger.error('Execution failed:', error);
  } finally {
    await helper.close();
  }
}

// If running this file directly
if (require.main === module) {
  main().catch(console.error);
}

module.exports = LinkedInCookieHelper; 