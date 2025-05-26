const { main: linkedinMain } = require('./linkedin');
const logger = require('./logger');

/**
 * Main function - run different scrapers based on command line arguments
 */
async function main() {
  try {
    // Get command line arguments
    const args = process.argv.slice(2);
    const scrapeType = args[0] || 'linkedin'; // Default to running LinkedIn scraper
    
    logger.info(`Starting scraper type: ${scrapeType}`);
    
    // Run different scrapers based on type
    switch (scrapeType) {
      case 'linkedin':
        await linkedinMain();
        break;
      // Future: Add other scraper types
      default:
        logger.warn(`Unknown scraper type: ${scrapeType}`);
        break;
    }
    
    logger.info('Scraper task completed');
  } catch (error) {
    logger.error('Scraper task failed:', error);
    process.exit(1);
  }
}

// Run main function
if (require.main === module) {
  main();
}

module.exports = { main }; 