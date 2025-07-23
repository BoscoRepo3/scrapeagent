const RSScraper = require('./rss-scraper');
const { LinkedInScraper } = require('./linkedin'); // 正确的解构导入
const { rssConfig, linkedinConfig } = require('./config');
const logger = require('./logger');

class ScrapeManager {
  constructor() {
    this.rssScraper = new RSScraper(rssConfig);
    this.linkedinScraper = new LinkedInScraper(linkedinConfig);
    this.isRunning = false;
    this.intervals = [];
  }

  /**
   * run once complete scrape (RSS + LinkedIn)
   */
  async runOnce() {
    try { 
      logger.info('=== start complete scrape task ===');
      
      // run RSS and LinkedIn scrape in parallel
      const results = await Promise.allSettled([
        this.runRSScrape(),
        this.runLinkedInScrape()
      ]);
      
      // process results
      const rssResult = results[0];
      const linkedinResult = results[1];
      
      logger.info('=== scrape task completed ===');
      
      if (rssResult.status === 'fulfilled') {
        logger.info('RSS scrape successfully');
      } else {
        logger.error('RSS scrape failed:', rssResult.reason);
      }
      
      if (linkedinResult.status === 'fulfilled') {
        logger.info('LinkedIn scrape successfully');
      } else {
        logger.error('LinkedIn scrape failed:', linkedinResult.reason);
      }
      
      return {
        rss: rssResult,
        linkedin: linkedinResult
      };
    } catch (error) {
      logger.error('complete scrape task failed:', error);
      throw error;
    }
  }

  /**
   * RSS scrape task
   */
  async runRSScrape() {
    try { 
      logger.info('🔄 start RSS scrape...');
      const results = await this.rssScraper.scrapeAll();
      
      const totalArticles = results.reduce((sum, r) => sum + r.count, 0);
      logger.info(`✅ RSS scrape completed, total ${totalArticles} articles`);
      
      return results;
    } catch (error) {
      logger.error('RSS scrape failed:', error);
      throw error;
    }
  }

  /**
   * LinkedIn scrape task
   */
  async runLinkedInScrape() {
    try {
      logger.info('🔄 start LinkedIn scrape...');
      
      await this.linkedinScraper.init();
      await this.linkedinScraper.login();
      
      // can choose to scrape home feed or specific user
      await this.linkedinScraper.visitFeed();
      const posts = await this.linkedinScraper.scrapePosts(10);
      
      await this.linkedinScraper.close();
      
      logger.info(`✅ LinkedIn scrape completed, total ${posts.length} posts`);
      
      return posts;
    } catch (error) {
      logger.error('LinkedIn scrape failed:', error);
      
      // ensure browser is closed
      try {
        await this.linkedinScraper.close();
      } catch (closeError) {
        logger.error('close LinkedIn browser failed:', closeError);
      }
      
      throw error;
    }
  }

  /**
   * start scheduled scrape
   */
  startScheduled() {
    if (this.isRunning) {
      logger.warn('scheduled scrape is running');
      return;
    }
    
    this.isRunning = true;
    logger.info('🚀 start scheduled scrape task');
    
    // RSS scrape - every 30 minutes with immediate first run
    logger.info(`📅 RSS scraper will run every ${rssConfig.updateInterval} minutes`);
    const rssInterval = setInterval(async () => {
      try {
        logger.info('⏰ Executing scheduled RSS scrape...');
        const startTime = Date.now();
        await this.runRSScrape();
        const duration = Date.now() - startTime;
        logger.info(`✅ Scheduled RSS scrape completed in ${duration}ms`);
      } catch (error) {
        logger.error('❌ Scheduled RSS scrape failed:', error);
      }
    }, rssConfig.updateInterval * 60 * 1000);
    
    // LinkedIn scrape - every 2 hours
    logger.info('📅 LinkedIn scraper will run every 2 hours');
    const linkedinInterval = setInterval(async () => {
      try {
        logger.info('⏰ Executing scheduled LinkedIn scrape...');
        const startTime = Date.now();
        await this.runLinkedInScrape();
        const duration = Date.now() - startTime;
        logger.info(`✅ Scheduled LinkedIn scrape completed in ${duration}ms`);
      } catch (error) {
        logger.error('❌ Scheduled LinkedIn scrape failed:', error);
      }
    }, 2 * 60 * 60 * 1000);
    
    this.intervals.push(rssInterval, linkedinInterval);
    
    // run RSS scrape immediately first, then LinkedIn after 30 seconds
    logger.info('🏃‍♂️ Running initial scrapes...');
    this.runRSScrape().then(() => {
      logger.info('✅ Initial RSS scrape completed');
    }).catch(error => {
      logger.error('❌ Initial RSS scrape failed:', error);
    });
    
    setTimeout(() => {
      this.runLinkedInScrape().then(() => {
        logger.info('✅ Initial LinkedIn scrape completed');
      }).catch(error => {
        logger.error('❌ Initial LinkedIn scrape failed:', error);
      });
    }, 30000); // wait 30 seconds before LinkedIn scrape
  }

  /**
   * start RSS-only scheduled scrape (for development/testing)
   */
  startRSSScheduled() {
    if (this.isRunning) {
      logger.warn('RSS scheduled scrape is already running');
      return;
    }
    
    this.isRunning = true;
    logger.info('🚀 Starting RSS-only scheduled scrape task');
    
    // RSS scrape with shorter interval for development
    const interval = Math.min(rssConfig.updateInterval, 5); // max 5 minutes for dev
    logger.info(`📅 RSS scraper will run every ${interval} minutes`);
    
    const rssInterval = setInterval(async () => {
      try {
        logger.info('⏰ Executing scheduled RSS scrape...');
        const startTime = Date.now();
        const results = await this.runRSScrape();
        const duration = Date.now() - startTime;
        const totalArticles = results.reduce((sum, r) => sum + r.count, 0);
        logger.info(`✅ Scheduled RSS scrape completed in ${duration}ms, fetched ${totalArticles} articles`);
      } catch (error) {
        logger.error('❌ Scheduled RSS scrape failed:', error);
      }
    }, interval * 60 * 1000);
    
    this.intervals.push(rssInterval);
    
    // run immediately first
    logger.info('🏃‍♂️ Running initial RSS scrape...');
    this.runRSScrape().then((results) => {
      const totalArticles = results.reduce((sum, r) => sum + r.count, 0);
      logger.info(`✅ Initial RSS scrape completed, fetched ${totalArticles} articles`);
    }).catch(error => {
      logger.error('❌ Initial RSS scrape failed:', error);
    });
  }

  /**
      * stop scheduled scrape
   */
  stopScheduled() {
    if (!this.isRunning) {
      logger.warn('scheduled scrape is not running');
      return;
    }
    
    this.isRunning = false;
    this.intervals.forEach(interval => clearInterval(interval));
    this.intervals = [];
    
    logger.info('⏹️ scheduled scrape stopped');
  }

  /**
   * run RSS scrape only
   */
  async runRSSOnly() {
    return await this.runRSScrape();
  }

  /**
   * run LinkedIn scrape only
   */
  async runLinkedInOnly() {
    return await this.runLinkedInScrape();
  }
}

/**
 * main function - decide the running mode by command line arguments
 */
async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] || 'once';
  
  const manager = new ScrapeManager();
  
  try {
    switch (mode) {
      case 'once':
        logger.info('mode: run once complete scrape');
        await manager.runOnce();
        break;
        
      case 'rss':
        logger.info('mode: run RSS scrape only');
        await manager.runRSSOnly();
        break;
        
      case 'linkedin':
        logger.info('mode: run LinkedIn scrape only');
        await manager.runLinkedInOnly();
        break;
        
      case 'scheduled':
        logger.info('mode: start scheduled scraping (RSS + LinkedIn)');
        manager.startScheduled();
        
        // keep process running
        process.on('SIGINT', () => {
          logger.info('Received SIGINT, stopping scheduled scraper...');
          manager.stopScheduled();
          process.exit(0);
        });
        
        // keep alive
        setInterval(() => {
          logger.debug('Scheduled scraper is running...');
        }, 5 * 60 * 1000); // log every 5 minutes
        break;
        
      case 'rss-scheduled':
        logger.info('mode: start RSS-only scheduled scraping');
        manager.startRSSScheduled();
        
        // keep process running
        process.on('SIGINT', () => {
          logger.info('Received SIGINT, stopping RSS scheduler...');
          manager.stopScheduled();
          process.exit(0);
        });
        
        // keep alive
        setInterval(() => {
          logger.debug('RSS scheduler is running...');
        }, 2 * 60 * 1000); // log every 2 minutes
        break;
        
      default:
        logger.error(`Unknown mode: ${mode}`);
        logger.info('Available modes: once, rss, linkedin, scheduled, rss-scheduled');
        process.exit(1);
    }
  } catch (error) {
    logger.error('Scrape manager failed:', error);
    process.exit(1);
  }
}

// if run directly
if (require.main === module) {
  main();
}

module.exports = ScrapeManager; 