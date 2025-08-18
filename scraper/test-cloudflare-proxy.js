const { chromium } = require('playwright');
require('dotenv').config({ path: '../.env' });

async function testCloudflareProxy() {
  console.log('🧪 Testing Cloudflare Worker Proxy with LinkedIn...');
  
  let browser;
  try {
    // Launch browser with Cloudflare Worker as proxy
    browser = await chromium.launch({
      headless: false, // Show browser for debugging
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox'
      ]
    });

    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 }
    });

    const page = await context.newPage();

    // Intercept requests and route through Cloudflare Worker
    await page.route('**/*', async (route) => {
      const request = route.request();
      
      // Only proxy LinkedIn requests
      if (request.url().includes('linkedin.com')) {
        const workerUrl = `https://scraper-proxy.bosco123haha.workers.dev/?url=${encodeURIComponent(request.url())}`;
        console.log(`🌐 Proxying: ${request.url()}`);
        
        try {
          const response = await fetch(workerUrl, {
            method: request.method(),
            headers: request.headers(),
            body: request.postData()
          });
          
          const body = await response.text();
          
          route.fulfill({
            status: response.status,
            headers: Object.fromEntries(response.headers.entries()),
            body: body
          });
        } catch (error) {
          console.error('❌ Proxy error:', error.message);
          route.continue();
        }
      } else {
        route.continue();
      }
    });

    console.log('🔗 Navigating to LinkedIn login...');
    await page.goto('https://www.linkedin.com/login');
    
    console.log('📝 Filling credentials...');
    await page.fill('#username', process.env.LINKEDIN_USERNAME);
    await page.fill('#password', process.env.LINKEDIN_PASSWORD);
    
    console.log('👆 Logging in...');
    await page.click('button[type="submit"]');
    
    console.log('⏳ Waiting for redirect...');
    await page.waitForNavigation({ timeout: 15000 });
    
    console.log(`📍 Current URL: ${page.url()}`);
    
    if (page.url().includes('feed') || page.url().includes('in/')) {
      console.log('✅ Login successful!');
      
      console.log('🎯 Testing target profile...');
      await page.goto('https://www.linkedin.com/in/alexander-windsor-472981367');
      
      await page.waitForTimeout(3000);
      
      // Try to extract basic profile info
      const name = await page.textContent('h1').catch(() => 'Not found');
      const headline = await page.textContent('.text-body-medium').catch(() => 'Not found');
      
      console.log('📊 Profile data:');
      console.log(`   Name: ${name}`);
      console.log(`   Headline: ${headline}`);
      console.log('✅ Cloudflare Worker proxy test successful!');
      
    } else {
      console.log('❌ Login failed or challenge detected');
      console.log(`Current URL: ${page.url()}`);
    }

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

// Run the test
testCloudflareProxy().catch(console.error);