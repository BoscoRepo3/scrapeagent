const { chromium } = require('playwright');

// LinkedIn凭证
const LINKEDIN_USERNAME = 'windsoralax@gmail.com';
const LINKEDIN_PASSWORD = 'AlexanderWindsor1028';

console.log('🚀 Starting LinkedIn Post Scraper...');
console.log('📧 LinkedIn Username:', LINKEDIN_USERNAME);
console.log('🔑 LinkedIn Password: ***');

async function scrapeLinkedInPosts() {
  let browser;
  
  try {
    console.log('🌐 Launching browser...');
    browser = await chromium.launch({
      headless: false, // Show browser window
      slowMo: 500 // Slow down operations
    });
    
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    
    // Login to LinkedIn
    console.log('🔗 Navigating to LinkedIn login...');
    await page.goto('https://www.linkedin.com/login', { waitUntil: 'networkidle' });
    
    console.log('📝 Filling login form...');
    await page.fill('input#username', LINKEDIN_USERNAME);
    await page.fill('input#password', LINKEDIN_PASSWORD);
    
    console.log('👆 Clicking login button...');
    await page.click('button[type="submit"]');
    
    console.log('⏳ Waiting for navigation...');
    await page.waitForNavigation({ timeout: 30000 });
    
    const currentUrl = page.url();
    console.log('📍 Current URL:', currentUrl);
    
    if (currentUrl.includes('checkpoint')) {
      console.log('🔐 LinkedIn requires additional verification');
      console.log('   Please complete verification in the browser window');
      console.log('⏳ Waiting 60 seconds for manual verification...');
      await page.waitForTimeout(60000);
      
      // Re-check URL        
      const newUrl = page.url();
      if (!newUrl.includes('feed')) {
        console.log('❌ Verification not completed, exiting...');
        return;
      }
    }
    
    // Ensure we are on the feed page
    if (!page.url().includes('feed')) {
      console.log('🔗 Navigating to LinkedIn feed...');
      await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'networkidle' });
    }
    
    console.log('✅ Successfully logged in to LinkedIn!');
    
    // Wait for posts to load
    console.log('📰 Waiting for posts to load...');
    await page.waitForSelector('.feed-shared-update-v2', { timeout: 15000 });
    
    // Scroll page to load more posts
    console.log('📜 Scrolling to load more posts...');
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await page.waitForTimeout(2000);
    }
    
    // Scrape posts
    console.log('🔍 Scraping posts...');
    const posts = await page.evaluate(() => {
      const postElements = document.querySelectorAll('.feed-shared-update-v2');
      const results = [];
      
      for (let i = 0; i < Math.min(postElements.length, 10); i++) {
        const post = postElements[i];
        
        try {
          // Get author information
          const authorElement = post.querySelector('.feed-shared-actor__name');
          const author = authorElement ? authorElement.textContent.trim() : 'Unknown Author';
          
          // Get author job/company
          const subtitleElement = post.querySelector('.feed-shared-actor__description');
          const subtitle = subtitleElement ? subtitleElement.textContent.trim() : '';
          
          // Get post content
          const contentElement = post.querySelector('.feed-shared-update-v2__description-wrapper');
          let content = '';
          if (contentElement) {
            // Remove "see more" etc. link text
            const textNodes = contentElement.cloneNode(true);
            const seeMoreLinks = textNodes.querySelectorAll('.feed-shared-inline-show-more-text__see-more-less-toggle');
            seeMoreLinks.forEach(link => link.remove());
            content = textNodes.textContent.trim();
          }
          
          // Get timestamp
          const timeElement = post.querySelector('time.feed-shared-actor__sub-description');
          const timestamp = timeElement ? 
            (timeElement.getAttribute('datetime') || timeElement.textContent.trim()) : 
            new Date().toISOString();
          
          // Get number of likes
          const likeElement = post.querySelector('.social-counts-reactions__count');
          const likes = likeElement ? likeElement.textContent.trim() : '0';
          
          // Get number of comments
          const commentElement = post.querySelector('.social-counts-comments__count');
          const comments = commentElement ? commentElement.textContent.trim() : '0';
          
          // Check if it contains real estate related keywords
          const realEstateKeywords = ['real estate', 'property', 'housing', 'home', 'listing', 'broker', 'realtor', 'vancouver', 'toronto', 'condo', 'house', 'sale', 'buy', 'rent'];
          const isRealEstateRelated = realEstateKeywords.some(keyword => 
            content.toLowerCase().includes(keyword) || 
            author.toLowerCase().includes(keyword) ||
            subtitle.toLowerCase().includes(keyword)
          );
          
          if (content.length > 10) { // Only save posts with actual content
            results.push({
              id: `post-${Date.now()}-${i}`,
              author,
              subtitle,
              content: content.substring(0, 300) + (content.length > 300 ? '...' : ''),
              timestamp,
              likes,
              comments,
              isRealEstateRelated,
              url: window.location.href
            });
          }
        } catch (error) {
          console.log(`Error processing post ${i}:`, error);
        }
      }
      
      return results;
    });
    
        // Show scraping results
    console.log('\n🎉 Scraping completed!');
    console.log(`📊 Total posts found: ${posts.length}`);
    
    const realEstatePosts = posts.filter(post => post.isRealEstateRelated);
    console.log(`🏠 Real estate related posts: ${realEstatePosts.length}`);
    
    console.log('\n=== 📝 SCRAPED POSTS ===');
    posts.forEach((post, index) => {
      console.log(`\n📄 Post ${index + 1} ${post.isRealEstateRelated ? '🏠' : ''}:`);
      console.log(`👤 Author: ${post.author}`);
      if (post.subtitle) console.log(`💼 Title: ${post.subtitle}`);
      console.log(`⏰ Time: ${post.timestamp}`);
      console.log(`👍 Likes: ${post.likes} | 💬 Comments: ${post.comments}`);
      console.log(`📝 Content: ${post.content}`);
      console.log('─'.repeat(80));
    });
    
    if (realEstatePosts.length > 0) {
      console.log('\n🏠 === REAL ESTATE RELATED POSTS ===');
      realEstatePosts.forEach((post, index) => {
        console.log(`\n🏠 Real Estate Post ${index + 1}:`);
        console.log(`👤 Author: ${post.author}`);
        console.log(`📝 Content: ${post.content}`);
        console.log('─'.repeat(50));
      });
    }
    
    // Keep browser open for a while
    console.log('\n⏳ Keeping browser open for 10 seconds to review...');
    await page.waitForTimeout(10000);
    
  } catch (error) {
    console.error('❌ Error occurred:', error.message);
    console.error('Stack trace:', error.stack);
  } finally {
    if (browser) {
      console.log('🔚 Closing browser...');
      await browser.close();
    }
    console.log('✨ LinkedIn scraping completed!');
  }
}

scrapeLinkedInPosts(); 