const { chromium } = require('playwright');
const { linkedinConfig } = require('./config');
const logger = require('./logger');
const db = require('./db');

class LinkedInScraper {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  /**
   * Initialize browser
   */
  async init() {
    try {
      logger.info('Initializing browser...');
      this.browser = await chromium.launch({
        headless: true
      });
      this.context = await this.browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36',
        viewport: { width: 1280, height: 800 }
      });
      this.page = await this.context.newPage();
      
      // Set timeout
      this.page.setDefaultTimeout(30000);
      
      logger.info('Browser initialized successfully');
    } catch (error) {
      logger.error('Browser initialization failed:', error);
      throw error;
    }
  }

  /**
   * Login to LinkedIn
   */
  async login() {
    try {
      logger.info('Attempting to login to LinkedIn...');
      
      // If there is a cookie, try to use it for login
      if (this.config.cookie) {
        await this.loginWithCookie();
        return;
      }
      
      // Otherwise, use username and password for login
      await this.page.goto('https://www.linkedin.com/login', { waitUntil: 'networkidle' });
      
      // Input username and password
      await this.page.fill('input#username', this.config.username);
      await this.page.fill('input#password', this.config.password);
      
      // Click login button
      await this.page.click('button[type="submit"]');
      
      // Wait for login to complete
      await this.page.waitForNavigation({ waitUntil: 'networkidle' });
      
        // Check if login is successful
      const currentUrl = this.page.url();
      if (currentUrl.includes('feed') || currentUrl.includes('checkpoint')) {
        logger.info('LinkedIn login successful');
      } else {
        // May need to handle captcha or other security checks
        logger.warn(`LinkedIn login redirected to unexpected page: ${currentUrl}`);
      }

      // Can save cookies for next use
      await this.saveCookies();
    } catch (error) {
      logger.error('LinkedIn login failed:', error);
      throw error;
    }
  }

  /**
   * Login with cookie
   */
  async loginWithCookie() {
    try {
      logger.info('Attempting to login with cookie...');
      
      // Parse cookie string
      const cookies = JSON.parse(this.config.cookie);
      
      // Set cookie
      await this.context.addCookies(cookies);
      
      // Visit home page to check login status   
      await this.page.goto('https://www.linkedin.com/feed/', { waitUntil: 'networkidle' });
      
      // Check if login is successful
      const isLoggedIn = await this.page.evaluate(() => {
        return !document.querySelector('.nav__button-secondary');
      });
      
      if (isLoggedIn) {
        logger.info('Login with cookie successful');
      } else {
        logger.warn('Login with cookie failed, cookie may have expired');
        // If cookie is invalid, try to use username and password for login
        await this.login();
      }
    } catch (error) {
      logger.error('Login with cookie failed:', error);
      throw error;
    }
  }

  /**
   * Save cookie for next use
   */
  async saveCookies() {
    try {
      const cookies = await this.context.cookies();
      logger.info(`Saved ${cookies.length} cookies`);
      // In actual project, cookies may need to be saved to file or database
      return JSON.stringify(cookies);
    } catch (error) {
      logger.error('Save cookie failed:', error);
      return null;
    }
  }

  /**
   * Visit specific user's LinkedIn profile
   * @param {string} username - LinkedIn username
   */
  async visitProfile(username) {
    try {
      logger.info(`Visiting user profile: ${username}`);
      await this.page.goto(`https://www.linkedin.com/in/${username}/`, { waitUntil: 'networkidle' });
      logger.info(`Successfully visited user profile: ${username}`);
    } catch (error) {
        logger.error(`Failed to visit user profile: ${username}`, error);
      throw error;
    }
  }

  /**
   * Visit LinkedIn home page feed  
   */
  async visitFeed() {
    try {
      logger.info('Visiting LinkedIn home page feed...');
      await this.page.goto('https://www.linkedin.com/feed/', { waitUntil: 'networkidle' });
      logger.info('Successfully visited LinkedIn home page feed');
    } catch (error) {
      logger.error('Failed to visit LinkedIn home page feed:', error);
      throw error;
    }
  }

  /**
   * Scrape posts from feed
   * @param {number} count - Number of posts to scrape
   * @returns {Array} - Array of scraped posts
   */
  async scrapePosts(count = 10) {
    try {
      logger.info(`Scraping ${count} LinkedIn posts...`);
      
      // Use selectors to scrape posts
      const postSelector = this.config.selectors.post.container;
      const authorSelector = this.config.selectors.post.author;
      const contentSelector = this.config.selectors.post.content;
      const timestampSelector = this.config.selectors.post.timestamp;
      
      // Wait for posts to load
      await this.page.waitForSelector(postSelector);
      
      // Scroll page to load more posts
      let loadedPosts = await this.page.$$(postSelector);
      while (loadedPosts.length < count) {
        // Scroll to page bottom
        await this.page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
        });
        
        // Wait for new posts to load
        await this.page.waitForTimeout(2000);
        
        // Recalculate number of loaded posts
        loadedPosts = await this.page.$$(postSelector);
        
        // Avoid infinite loop
        if (loadedPosts.length >= 50 || loadedPosts.length >= count) {
          break;
        }
      }
      
      // Extract post data
      const posts = [];
      for (let i = 0; i < Math.min(loadedPosts.length, count); i++) {
        const post = loadedPosts[i];
        
          // Get post ID (use index as temporary ID, should extract real ID in actual project)
        const id = await post.evaluate((el, i) => {
          // Try to extract real ID of the post
          const dataUrn = el.getAttribute('data-urn');
          const dataId = el.getAttribute('data-id');
          return dataUrn || dataId || `post-${Date.now()}-${i}`;
        }, i);
        
            // Get author name
        const authorElement = await post.$(authorSelector);
        const author = authorElement 
          ? await authorElement.evaluate(el => el.textContent.trim()) 
          : 'Unknown author';
        
        // Get post content
        const contentElement = await post.$(contentSelector);
        const content = contentElement 
          ? await contentElement.evaluate(el => el.textContent.trim()) 
          : '';
        
        // Get timestamp
        const timestampElement = await post.$(timestampSelector);
        const timestamp = timestampElement 
          ? await timestampElement.evaluate(el => el.dateTime || el.textContent.trim()) 
          : new Date().toISOString();
        
          // Collect post data
        posts.push({
          id,
          author,
          content,
          timestamp,
          url: this.page.url()
        });
      }
      
      logger.info(`Successfully scraped ${posts.length} LinkedIn posts`);
      return posts;
    } catch (error) {
      logger.error('Failed to scrape LinkedIn posts:', error);
      throw error;
    }
  }

  /**
   * Close browser
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Browser closed');
    }
  }
}

/**
 * Main function
 */
async function main() {
  const scraper = new LinkedInScraper(linkedinConfig);
  
  try {
    // Test database connection
    await db.testConnection();
    
    // Initialize browser
    await scraper.init();
    
    // Login to LinkedIn
    await scraper.login();
    
    // Visit Feed
    await scraper.visitFeed();
    
    // Scrape posts
    const posts = await scraper.scrapePosts(20);
    
    // Save posts to database
    if (posts.length > 0) {
      await db.saveBatchLinkedInPosts(posts);
    }
    
    logger.info('LinkedIn scraping task completed');
  } catch (error) {
    logger.error('LinkedIn scraping task failed:', error);
  } finally {
      // Close browser
    await scraper.close();
  }
}

  // If this script is run directly, execute main function
if (require.main === module) {
  main().catch(err => {
    logger.error('Script execution failed:', err);
    process.exit(1);
  });
}

module.exports = {
  LinkedInScraper,
  main
}; 