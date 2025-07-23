const RSScraper = require('../src/rss-scraper');
const { rssConfig } = require('../src/config');

async function testRSS() {
  console.log('test RSS Scraper...\n'); 
  
  try {
    const scraper = new RSScraper(rssConfig);
    
    console.log('configured RSS sources:');
    rssConfig.feeds.forEach((feed, index) => {
      console.log(`  ${index + 1}. ${feed.name}: ${feed.url}`);
      console.log(`     ${feed.description}`);
    });
    console.log('');
    
    // test single feed
    for (const feed of rssConfig.feeds) {
      console.log(`test ${feed.name}...`);
      try {
        const articles = await scraper.scrapeFeed(feed);
        console.log(`✅ ${feed.name}: successfully get ${articles.length} relevant articles`);
        
        if (articles.length > 0) {
          console.log(`    latest article: "${articles[0].title}"`);
          console.log(`    published time: ${articles[0].published}`);
          console.log(`    link: ${articles[0].link}`);
        }
      } catch (error) {
        console.log(`❌ ${feed.name}: ${error.message}`);
      }
      console.log('');
    }
    
    console.log('RSS test completed!');
    
  } catch (error) {
    console.error('❌ RSS test failed:', error);
  }
}

if (require.main === module) {
  testRSS()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('test script failed:', error);
      process.exit(1);
    });
} 