const { chromium } = require('playwright');

    // Set LinkedIn credentials directly (please replace with your own credentials)
const LINKEDIN_USERNAME = 'windsoralax@gmail.com';
const LINKEDIN_PASSWORD = 'AlexanderWindsor1028';

console.log('🚀 Starting LinkedIn scraper test...');
console.log('📧 LinkedIn Username:', LINKEDIN_USERNAME);
console.log('🔑 LinkedIn Password: ***');

async function testLinkedIn() {
  let browser;
  
  try {
    console.log('🌐 Launching browser...');
    browser = await chromium.launch({
      headless: false, // Show browser window, so you can see what's happening
      slowMo: 1000 // Slow down operations, so you can observe
    });
    
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    });
    const page = await context.newPage();
    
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
    
    if (currentUrl.includes('feed')) {
      console.log('✅ Login successful!');
      
      console.log('📰 Waiting for posts to load...');
      try {
        await page.waitForSelector('.feed-shared-update-v2', { timeout: 10000 });
        
        const postCount = await page.$$eval('.feed-shared-update-v2', posts => posts.length);
        console.log(`📊 Found ${postCount} posts on the page`);
        
        if (postCount > 0) {
          console.log('🎉 Posts found! Scraper is working correctly.');
          
          // Try to fetch information of the first post
          const firstPost = await page.$eval('.feed-shared-update-v2', post => {
            const authorElement = post.querySelector('.feed-shared-actor__name');
            const contentElement = post.querySelector('.feed-shared-update-v2__description-wrapper');
            
            return {
              author: authorElement ? authorElement.textContent.trim() : 'Unknown',
              content: contentElement ? contentElement.textContent.trim().substring(0, 100) + '...' : 'No content'
            };
          });
          
          console.log('📝 Sample post:');
          console.log('   Author:', firstPost.author);
          console.log('   Content:', firstPost.content);
        }
      } catch (error) {
        console.log('⚠️  Could not find posts, but login was successful');
      }
    } else if (currentUrl.includes('checkpoint')) {
      console.log('🔐 LinkedIn requires additional verification (checkpoint)');
      console.log('   Please complete the verification in the browser window');
      
      // Wait for user to manually complete verification
      console.log('⏳ Waiting 60 seconds for manual verification...');
      await page.waitForTimeout(60000);
      
    } else {
      console.log('❌ Login may have failed or requires additional verification');
      console.log('   Current URL:', currentUrl);
    }
    
      // Keep browser open for a while, so you can observe the result
    console.log('⏳ Keeping browser open for 10 seconds...');
    await page.waitForTimeout(10000);
    
  } catch (error) {
    console.error('❌ Error occurred:', error.message);
    console.error('Stack trace:', error.stack);
  } finally {
    if (browser) {
      console.log('🔚 Closing browser...');
      await browser.close();
    }
    console.log('✨ Test completed!');
  }
}

testLinkedIn(); 