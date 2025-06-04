const { chromium } = require('playwright');
const { linkedinConfig } = require('./src/config');
const logger = require('./src/logger');

class LinkedInDebugger {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  async init() {
    try {
      logger.info('Starting debug browser...');
      this.browser = await chromium.launch({
        headless: false,  // Show browser
        slowMo: 1000     // Slow down actions, for observation
      });
      this.context = await this.browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36',
        viewport: { width: 1280, height: 800 }
      });
      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);
      logger.info('Debug browser started successfully');
    } catch (error) {
      logger.error('Debug browser startup failed:', error);
      throw error;
    }
  }

  async loginWithCookie() {
    try {
      logger.info('Logging in with cookie...');
      const cookies = JSON.parse(this.config.cookie);
      await this.context.addCookies(cookies);
      
      await this.page.goto('https://www.linkedin.com/feed/', { 
        waitUntil: 'domcontentloaded',
        timeout: 30000 
      });
      
      await this.page.waitForTimeout(3000);
      logger.info('Cookie login completed');
    } catch (error) {
      logger.error('Cookie login failed:', error);
      throw error;
    }
  }

  async debugSelectors() {
    try {
      logger.info('Starting selector debugging...');
      
      // Wait for page to stabilize
      await this.page.waitForTimeout(5000);
      
      // Check post container
      const oldContainerSelector = '.feed-shared-update-v2';
      const newContainerSelectors = [
        '[data-id^="urn:li:activity"]',
        '.feed-shared-update-v2',
        '.update-components-actor',
        '[data-urn]',
        '.ember-view .update-components-actor',
        '.artdeco-card'
      ];
      
      console.log('\n=== Debugging post container selectors ===');
      
      for (const selector of newContainerSelectors) {
        const elements = await this.page.$$(selector);
        console.log(`Selector "${selector}": found ${elements.length} elements`);
        
        if (elements.length > 0) {
          // Check content of first element
          const firstElement = elements[0];
          const html = await firstElement.innerHTML();
          console.log(`First element HTML snippet: ${html.substring(0, 200)}...`);
        }
      }
      
      // If post container found, continue checking author and content selectors
      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      if (posts.length > 0) {
        console.log(`\nFound ${posts.length} posts, checking first post structure:`);
        
        const firstPost = posts[0];
        
        // Check author selectors
        const authorSelectors = [
          '.feed-shared-actor__name',
          '.update-components-actor__name',
          '.ember-view .update-components-actor__name',
          '[data-control-name="actor_name"]',
          '.update-components-actor__title',
          'span[aria-hidden="true"]'
        ];
        
        console.log('\n=== Debugging author selectors ===');
        for (const selector of authorSelectors) {
          const authorEl = await firstPost.$(selector);
          if (authorEl) {
            const text = await authorEl.textContent();
            console.log(`✅ Author selector "${selector}": "${text?.trim()}"`);
          } else {
            console.log(`❌ Author selector "${selector}": not found`);
          }
        }
        
        // Check content selectors
        const contentSelectors = [
          '.feed-shared-update-v2__description-wrapper',
          '.update-components-text',
          '.update-components-article',
          '.feed-shared-text',
          '.ember-view .update-components-text',
          '[data-test-id="main-feed-activity-card"] .update-components-text'
        ];
        
        console.log('\n=== Debugging content selectors ===');
        for (const selector of contentSelectors) {
          const contentEl = await firstPost.$(selector);
          if (contentEl) {
            const text = await contentEl.textContent();
            console.log(`✅ Content selector "${selector}": "${text?.trim().substring(0, 100)}..."`);
          } else {
            console.log(`❌ Content selector "${selector}": not found`);
          }
        }
        
        // Output first post's full HTML structure (partial)
        const postHtml = await firstPost.innerHTML();
        console.log(`\n=== First post's HTML structure (first 500 characters) ===`);
        console.log(postHtml.substring(0, 500));
      }
      
      // Pause to allow user to inspect page
      console.log('\n=== Browser will remain open for 5 minutes, you can manually inspect the page structure ===');
      await this.page.waitForTimeout(300000); // 5 minutes
      
    } catch (error) {
      logger.error('Selector debugging failed:', error);
      throw error;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Debug browser closed');
    }
  }
}

async function main() {
  const linkedinDebugger = new LinkedInDebugger(linkedinConfig);
  
  try {
    await linkedinDebugger.init();
    
    if (linkedinConfig.cookie) {
      await linkedinDebugger.loginWithCookie();
    }
    
    await linkedinDebugger.debugSelectors();
    
  } catch (error) {
    logger.error('Debug failed:', error);
  } finally {
    await linkedinDebugger.close();
  }
}

main().catch(err => {
  logger.error('Script execution failed:', err);
  process.exit(1);
}); 