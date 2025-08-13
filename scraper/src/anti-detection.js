const logger = require("./logger");

class AntiDetectionManager {
  constructor() {
    this.userAgents = [
      // Chrome Windows
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
      
      // Chrome macOS
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
      
      // Firefox
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/121.0",
      
      // Safari
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15"
    ];
    
    this.viewports = [
      { width: 1920, height: 1080 },
      { width: 1366, height: 768 },
      { width: 1536, height: 864 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 }
    ];
    
    this.timezones = [
      'America/New_York',
      'America/Los_Angeles', 
      'America/Chicago',
      'America/Toronto',
      'Europe/London',
      'Europe/Berlin'
    ];
    
    this.languages = [
      'en-US,en;q=0.9',
      'en-GB,en;q=0.9',
      'en-CA,en;q=0.9,fr;q=0.8'
    ];
  }

  getRandomUserAgent() {
    return this.userAgents[Math.floor(Math.random() * this.userAgents.length)];
  }

  getRandomViewport() {
    return this.viewports[Math.floor(Math.random() * this.viewports.length)];
  }

  getRandomTimezone() {
    return this.timezones[Math.floor(Math.random() * this.timezones.length)];
  }

  getRandomLanguage() {
    return this.languages[Math.floor(Math.random() * this.languages.length)];
  }

  /**
   * Generate human-like random delays
   */
  getHumanDelay(base = 3000, variance = 2000) {
    // Add gaussian-like distribution for more human patterns
    const gaussian = () => {
      let u = 0, v = 0;
      while(u === 0) u = Math.random();
      while(v === 0) v = Math.random();
      return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    };
    
    const delay = base + (gaussian() * variance / 3);
    return Math.max(1000, Math.min(15000, Math.floor(delay)));
  }

  /**
   * Get residential proxy configuration
   */
  getProxyConfig() {
    if (process.env.PROXY_ENABLED !== 'true') {
      logger.warn("⚠️ No proxy enabled - LinkedIn will likely block cloud IPs");
      return null;
    }

    // Support multiple proxy formats
    const proxyList = process.env.PROXY_LIST ? 
      process.env.PROXY_LIST.split(',') : 
      [process.env.PROXY_SERVER].filter(Boolean);
    
    if (proxyList.length === 0) {
      logger.error("❌ PROXY_ENABLED=true but no proxies configured");
      return null;
    }

    // Rotate through available proxies
    const proxyIndex = Math.floor(Math.random() * proxyList.length);
    const selectedProxy = proxyList[proxyIndex].trim();
    
    const config = { server: selectedProxy };
    
    // Add authentication if available
    if (process.env.PROXY_USERNAME && process.env.PROXY_PASSWORD) {
      config.username = process.env.PROXY_USERNAME;
      config.password = process.env.PROXY_PASSWORD;
    }
    
    logger.info(`🌐 Using proxy ${proxyIndex + 1}/${proxyList.length}: ${selectedProxy}`);
    return config;
  }

  /**
   * Apply stealth techniques to page
   */
  async applyStealthTechniques(page) {
    try {
      // Override navigator properties
      await page.addInitScript(() => {
        // Remove webdriver property
        delete Object.getPrototypeOf(navigator).webdriver;
        
        // Mock plugins
        Object.defineProperty(navigator, 'plugins', {
          get: () => [1, 2, 3, 4, 5].map(() => ({}))
        });

        // Mock languages
        Object.defineProperty(navigator, 'languages', {
          get: () => ['en-US', 'en']
        });

        // Mock permissions
        const originalQuery = window.navigator.permissions.query;
        window.navigator.permissions.query = (parameters) => (
          parameters.name === 'notifications' ?
            Promise.resolve({ state: Notification.permission }) :
            originalQuery(parameters)
        );

        // Override chrome runtime
        if (!window.chrome) {
          window.chrome = {};
        }
        if (!window.chrome.runtime) {
          window.chrome.runtime = {};
        }
        
        // Mock canvas fingerprinting
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type) {
          const context = getContext.call(this, type);
          if (type === '2d') {
            const imageData = context.getImageData;
            context.getImageData = function(...args) {
              const data = imageData.apply(this, args);
              // Add slight noise to canvas fingerprint
              for (let i = 0; i < data.data.length; i += 4) {
                data.data[i] += Math.floor(Math.random() * 3) - 1;
                data.data[i + 1] += Math.floor(Math.random() * 3) - 1;
                data.data[i + 2] += Math.floor(Math.random() * 3) - 1;
              }
              return data;
            };
          }
          return context;
        };

        // Mock WebGL fingerprinting
        const getParameter = WebGLRenderingContext.prototype.getParameter;
        WebGLRenderingContext.prototype.getParameter = function(parameter) {
          if (parameter === 37445) {  // UNMASKED_VENDOR_WEBGL
            return 'Intel Inc.';
          }
          if (parameter === 37446) {  // UNMASKED_RENDERER_WEBGL
            return 'Intel Iris OpenGL Engine';
          }
          return getParameter.call(this, parameter);
        };
      });

      logger.info("✅ Stealth techniques applied");
    } catch (error) {
      logger.error("❌ Failed to apply stealth techniques:", error.message);
    }
  }

  /**
   * Create context with anti-detection settings
   */
  async createStealthContext(browser) {
    const userAgent = this.getRandomUserAgent();
    const viewport = this.getRandomViewport();
    const timezone = this.getRandomTimezone();
    const language = this.getRandomLanguage();
    
    const contextOptions = {
      userAgent,
      viewport,
      timezoneId: timezone,
      locale: language.split(',')[0],
      extraHTTPHeaders: {
        'Accept-Language': language,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Charset': 'utf-8, iso-8859-1;q=0.5',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"macOS"',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1'
      },
      ignoreHTTPSErrors: true,
      javaScriptEnabled: true,
      permissions: ['geolocation', 'notifications'],
      geolocation: this.getRandomLocation(),
      colorScheme: Math.random() > 0.5 ? 'dark' : 'light'
    };

    logger.info(`🎭 Creating stealth context: ${userAgent.split(' ')[userAgent.split(' ').length - 1]} ${viewport.width}x${viewport.height} ${timezone}`);
    
    return await browser.newContext(contextOptions);
  }

  getRandomLocation() {
    const locations = [
      { latitude: 40.7128, longitude: -74.0060 }, // New York
      { latitude: 34.0522, longitude: -118.2437 }, // Los Angeles  
      { latitude: 41.8781, longitude: -87.6298 }, // Chicago
      { latitude: 43.6532, longitude: -79.3832 }, // Toronto
      { latitude: 51.5074, longitude: -0.1278 }, // London
    ];
    return locations[Math.floor(Math.random() * locations.length)];
  }

  /**
   * Add random mouse movements and scrolling
   */
  async addHumanBehavior(page) {
    try {
      // Random mouse movements
      await page.mouse.move(
        Math.random() * 1000, 
        Math.random() * 600,
        { steps: Math.floor(Math.random() * 10) + 5 }
      );
      
      // Random scrolling patterns
      const scrollCount = Math.floor(Math.random() * 3) + 1;
      for (let i = 0; i < scrollCount; i++) {
        const scrollY = Math.random() * 500 + 100;
        await page.evaluate((y) => window.scrollBy(0, y), scrollY);
        await page.waitForTimeout(this.getHumanDelay(500, 300));
      }
      
      logger.debug("🖱️ Added human-like mouse and scroll behavior");
    } catch (error) {
      logger.debug("⚠️ Failed to add human behavior:", error.message);
    }
  }

  /**
   * Intelligent rate limiting based on LinkedIn's patterns
   */
  async smartDelay(actionType = 'default') {
    const delays = {
      page_load: { base: 8000, variance: 4000 },
      login: { base: 10000, variance: 5000 },
      scroll: { base: 2000, variance: 1500 },
      post_extraction: { base: 1500, variance: 1000 },
      between_posts: { base: 3000, variance: 2000 },
      default: { base: 3000, variance: 2000 }
    };
    
    const delayConfig = delays[actionType] || delays.default;
    const delay = this.getHumanDelay(delayConfig.base, delayConfig.variance);
    
    logger.debug(`⏰ Smart delay (${actionType}): ${delay}ms`);
    return delay;
  }
}

module.exports = AntiDetectionManager;