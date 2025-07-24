const { chromium } = require("playwright");
const { linkedinConfig } = require("../src/config");
const logger = require("../src/logger");
const db = require("../src/db");

class ImprovedLinkedInScraper {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  async init() {
    try {
      logger.info("🚀 improved linkedin scraper init...");      

      // Use headless mode for production, allow override for debugging
      const headless = process.env.BROWSER_HEADLESS !== "false";
      this.browser = await chromium.launch({
        headless: headless,
        slowMo: 100, // faster, less waiting
        timeout: 30000, // reduced timeout
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-first-run'
        ]
      });

      this.context = await this.browser.newContext({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 800 },
        extraHTTPHeaders: {
          "Accept-Language": "en-US,en;q=0.9",
        },
        ignoreHTTPSErrors: true, // Ignore SSL certificate errors
        javaScriptEnabled: true,
      });

      this.page = await this.context.newPage();
      
      // Set various timeouts
      this.page.setDefaultTimeout(45000); // Increase default timeout
      this.page.setDefaultNavigationTimeout(45000); // Navigation timeout
      
      // Add error handlers to prevent unexpected closure
      this.page.on('pageerror', (error) => {
        logger.warn('⚠️ Page error detected:', error.message);
      });
      
      this.page.on('requestfailed', (request) => {
        logger.warn('⚠️ Request failed:', request.url(), request.failure()?.errorText);
      });

      logger.info("✅ improved linkedin scraper init success");
    } catch (error) {
      logger.error("❌ improved linkedin scraper init failed:", error.message || String(error));
      throw error;
    }
  }

  async loginWithCookieOrCredentials() {
    // 首先尝试cookie登录
    if (this.config.cookie) {
      try {
        logger.info("🍪 try to login with cookie...");
        
        const cookies = JSON.parse(this.config.cookie);
        await this.context.addCookies(cookies);

        logger.info("🔄 navigating to LinkedIn feed with cookies...");
        
        await this.page.goto("https://www.linkedin.com/feed/", {
          waitUntil: "domcontentloaded",
          timeout: 45000, // Increased timeout
        });

        logger.info("✅ page navigation completed, checking login status...");
        await this.page.waitForTimeout(1500); // reduced wait time
        
        // 检测是否在 "Welcome Back" 页面
        const isWelcomeBackPage = await this.page.evaluate(() => {
          const h1Text = document.querySelector('h1')?.textContent || '';
          const hasWelcomeBackText = h1Text.includes('Welcome Back') || h1Text.includes('欢迎回来');
          const hasAccountSelector = document.querySelector('[data-test-id*="account"]') !== null ||
                                    document.querySelector('.account-selector') !== null ||
                                    document.querySelector('button[type="button"]') !== null;
          
          console.log('detect page status :', {    
            h1Text,
            hasWelcomeBackText,
            hasAccountSelector,
            url: window.location.href
          });
          
          return hasWelcomeBackText && hasAccountSelector;
        });

        if (isWelcomeBackPage) {
          logger.info("🔄 detect welcome back page, try to click first account...");
          
          // 截屏用于调试
          await this.page.screenshot({ path: 'debug-welcome-back.png', fullPage: true });
          logger.info("📸 save welcome back page screenshot: debug-welcome-back.png");
          
          // 等待页面完全加载
          await this.page.waitForTimeout(1000); // reduced wait time
          
          // 尝试多种方法找到并点击第一个账号
          let clickSuccess = false;
          
          // 方法1: 使用更精确的选择器
          const accountSelectors = [
            // 最常见的账号选择器
            'button:has-text("@gmail.com")',
            'button:has-text("@"):first',
            'div[role="button"]:has-text("@gmail.com")',
            'div[role="button"]:has-text("@"):first',
            
            // 通过数据属性选择
            '[data-test-id*="account"]:first-of-type',
            '[data-test-id*="identity"]:first-of-type',
            
            // 通过结构选择第一个账号
            '.account-selector > button:first-child',
            '.account-list > button:first-child',
            '.identity-picker > button:first-child',
            
            // 更通用的按钮选择器
            'button[type="button"]:has-text("@"):first',
            'button:not(:has-text("Sign in")):not(:has-text("Join")):first-of-type'
          ];

          for (const selector of accountSelectors) {
            try {
              const element = await this.page.$(selector);
              if (element) {
                const text = await element.textContent();
                logger.info(`🎯 find account button: "${text}" (selector: ${selector})`);
                
                // 确保元素可见并可点击
                await element.scrollIntoViewIfNeeded();
                await this.page.waitForTimeout(500);
                
                await element.click();
                logger.info(`✅ click first account success (selector: ${selector})`);
                clickSuccess = true;
                break;
              }
            } catch (e) {
              logger.debug(`try selector ${selector} failed: ${e.message}`);
            }
          }

          // 方法2: 如果上面的选择器都失败，使用 JavaScript 查找包含邮箱的元素
          if (!clickSuccess) {
            logger.info("🔄 try to find account with javascript method...");
            
            clickSuccess = await this.page.evaluate(() => {
              // 查找包含邮箱地址的元素
              const elements = Array.from(document.querySelectorAll('*'));
              const emailElements = elements.filter(el => {
                const text = el.textContent || '';
                return text.includes('@gmail.com') || text.includes('@') && 
                       el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' ||
                       el.closest('button') !== null;
              });

              console.log('find email related elements:', emailElements.length);

              if (emailElements.length > 0) {
                // 选择第一个包含邮箱的可点击元素
                for (const el of emailElements) {
                  const clickableEl = el.tagName === 'BUTTON' ? el : el.closest('button') || el.closest('[role="button"]');
                  if (clickableEl && clickableEl.offsetParent !== null) {
                    console.log('click element:', clickableEl.textContent);
                    clickableEl.click();
                    return true;
                  }
                }
              }

              // 如果没找到邮箱元素，查找第一个不是"Sign in with another account"的按钮
              const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
              for (const btn of buttons) {
                const text = btn.textContent || '';
                if (!text.includes('Sign in with another') && 
                    !text.includes('Join now') && 
                    !text.includes('更多') &&
                    !text.includes('More') &&
                    text.trim().length > 5 &&
                    btn.offsetParent !== null) {
                  console.log('click first suitable button:', text);
                  btn.click();
                  return true;
                }
              }

              return false;
            });
            
            if (clickSuccess) {
              logger.info("✅ click first account with javascript method success");
            }
          }

          if (!clickSuccess) {
            logger.warn("⚠️ cannot click first account, maybe need manual operation or page structure changed");
            
            // list all buttons for debugging
            const buttons = await this.page.evaluate(() => {
              return Array.from(document.querySelectorAll('button, [role="button"]')).map(btn => ({
                text: btn.textContent?.trim() || '',
                tagName: btn.tagName,
                role: btn.getAttribute('role'),
                visible: btn.offsetParent !== null
              }));
            });
            
            logger.debug("all buttons on page:", JSON.stringify(buttons, null, 2));
          }

          // wait for page jump
          await this.page.waitForTimeout(1500); // reduced wait time
        }
        
        // check if login success
        const isLoggedIn = await this.page.evaluate(() => {
          return !document.querySelector('.nav__button-secondary') &&
                 !document.querySelector('h1')?.textContent?.includes('Welcome Back') &&
                 !document.querySelector('h1')?.textContent?.includes('欢迎回来');
        });

        if (isLoggedIn) {
          logger.info("✅ login with cookie success");
          return;
        } else {
          logger.warn("⚠️ cookie login failed, falling back to username/password");
        }
        
      } catch (error) {
        logger.warn("⚠️ cookie login error:", error.message || error.toString() || 'Unknown error');
        logger.info("🔄 falling back to username/password login...");
      }
    }

    // 如果cookie登录失败，使用用户名密码登录
    try {
      logger.info("🔑 try to login with username and password...");
      
      // Check if browser/page is still alive
      if (!this.page || this.page.isClosed()) {
        throw new Error('Page has been closed, cannot proceed with login');
      }
      
      logger.info("🔄 navigating to LinkedIn login page...");
      await this.page.goto("https://www.linkedin.com/login", {
        waitUntil: "domcontentloaded", 
        timeout: 45000, // Increased timeout
      });

      logger.info("✅ login page loaded, waiting for elements...");
      await this.page.waitForTimeout(3000); // Increased wait time
      
      // 调试：截图并检查页面内容
      await this.page.screenshot({ path: 'debug-login-page.png', fullPage: true });
      logger.info("📸 save login page screenshot: debug-login-page.png");
      
      const pageUrl = this.page.url();
      const pageTitle = await this.page.title();
      logger.info(`🔍 current page: ${pageUrl} - title: ${pageTitle}`);
      
      // 检查页面上是否有用户名输入框
      const usernameExists = await this.page.$('input#username');
      const alternativeSelectors = await this.page.evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('input'));
        return inputs.map(input => ({
          id: input.id,
          name: input.name,
          type: input.type,
          placeholder: input.placeholder,
          className: input.className
        }));
      });
      
      logger.info(`🔍 username input box exists: ${!!usernameExists}`);
      logger.info(`🔍 all input boxes on page: ${alternativeSelectors.length} inputs found`);
      
      let usernameSelector = 'input#username';
      let passwordSelector = 'input#password';
      
      if (usernameExists) {
        await this.page.waitForSelector('input#username', { timeout: 10000 });
      } else {
        // 尝试其他可能的选择器
        const alternativeUsernameSelectors = [
          'input[name="session_key"]',
          'input[name="username"]',
          'input[type="email"]',
          'input[placeholder*="email"]',
          'input[placeholder*="Email"]'
        ];
        
        let foundSelector = null;
        for (const selector of alternativeUsernameSelectors) {
          const element = await this.page.$(selector);
          if (element) {
            foundSelector = selector;
            usernameSelector = selector;
            logger.info(`✅ find alternative username input box: ${selector}`);
            break;
          }
        }
        
        if (!foundSelector) {
          throw new Error('cannot find username input box, maybe need manual operation or page structure changed');
        }
        
        // 也尝试找到对应的密码输入框
        const passwordElement = await this.page.$('input[type="password"]');
        if (passwordElement) {
          passwordSelector = 'input[type="password"]';
        }
      }

      logger.info(`🔍 using username selector: ${usernameSelector}`);
      logger.info(`🔍 using password selector: ${passwordSelector}`);
      
      // Fill username and password with error checking
      logger.info("🔄 filling username...");
      await this.page.fill(usernameSelector, this.config.username);
      await this.page.waitForTimeout(500);
      
      logger.info("🔄 filling password...");
      await this.page.fill(passwordSelector, this.config.password);
      await this.page.waitForTimeout(500);
      
      logger.info("🔄 clicking submit button...");
      await this.page.click('button[type="submit"]');

      logger.info("⏳ waiting for login to complete...");
      await this.page.waitForTimeout(8000); // Increased wait time for login
      
      // Verify we're still on a valid page
      try {
        const currentUrl = this.page.url();
        logger.info(`🔍 login completed, current page: ${currentUrl}`);
      } catch (urlError) {
        logger.warn("⚠️ unable to get current URL, page may have issues");
      }
      
      logger.info("✅ login with username and password completed");

    } catch (error) {
      logger.error("❌ login failed:", error.message || String(error));
      throw error;
    }
  }

  /**
   * improved author extraction logic
   */
  async extractAuthorInfo(post) {
    const authorSelectors = [
      // standard selectors
      ".update-components-actor__title span[aria-hidden='true']",
      ".update-components-actor__title a",
      ".update-components-actor__title",
      
      // new style selectors
      ".feed-shared-actor__name",
      ".feed-shared-actor__title",
      
      // backup selectors
      "[data-control-name='actor_name']",
      ".actor-name",
      ".post-author",
      
      // more generic selectors
      "span[dir='ltr'][aria-hidden='true']",
      "a[data-control-name='actor_name'] span",
      
      // last resort
      ".feed-shared-actor div span:first-child",
      ".update-components-actor div span:first-child"
    ];

    for (const selector of authorSelectors) {
      try {
        const elements = await post.$$(selector);
        
        for (const element of elements) {
          const text = await element.textContent();
          if (text && text.trim()) {
            const cleanedText = this.cleanAuthorName(text.trim());
            if (cleanedText && cleanedText !== 'LinkedIn' && !cleanedText.includes('•')) {
              logger.info(`✅ find author: "${cleanedText}" (using selector: ${selector})`);
              return cleanedText;
            }
          }
        }
      } catch (e) {
        // continue to next selector
      }
    }

    // if all selectors fail, try javascript method
    try {
      const jsAuthor = await post.evaluate(() => {
        // try multiple methods to find author name
        const methods = [
          () => document.querySelector("[data-control-name='actor_name']")?.textContent,
          () => document.querySelector(".feed-shared-actor__name")?.textContent,
          () => document.querySelector(".update-components-actor__title")?.textContent,
          () => {
            const spans = Array.from(document.querySelectorAll('span[aria-hidden="true"]'));
            return spans.find(span => {
              const text = span.textContent.trim();
              return text && text.length > 2 && text.length < 100 && !text.includes('•');
            })?.textContent;
          }
        ];

        for (const method of methods) {
          try {
            const result = method();
            if (result && result.trim()) {
              return result.trim();
            }
          } catch (e) {
            // continue to next method
          }
        }
        return null;
      });

      if (jsAuthor) {
        const cleanedAuthor = this.cleanAuthorName(jsAuthor);
        if (cleanedAuthor) {
          logger.info(`✅ JS method find author: "${cleanedAuthor}"`);
          return cleanedAuthor;
        }
      }
    } catch (e) {
      // javascript method also failed
    }

    logger.warn("⚠️ cannot extract author info");
    return "Unknown Author";
  }

  /**
   * clean author name
   */
  cleanAuthorName(rawName) {
    if (!rawName) return null;

    let cleaned = rawName
      // remove duplicate text (e.g. "CNBCCNBC" -> "CNBC")
      .replace(/(.+?)\1+/g, '$1')
      
      // remove LinkedIn specific elements
      .replace(/\s*•\s*\d+(st|nd|rd|th)\+.*$/g, '')
      .replace(/\s*•\s*.*$/g, '')
      
      // remove extra whitespace
      .replace(/\s+/g, ' ')
      .trim();

    // filter out invalid names
    if (!cleaned || 
        cleaned.length < 2 || 
        cleaned.length > 100 || 
        cleaned === 'LinkedIn' ||
        cleaned.includes('Follow') ||
        cleaned.includes('Connect')) {
      return null;
    }

    return cleaned;
  }

  /**
   * improved content extraction with mention link detection
   */
  async extractContent(post) {
    const contentSelectors = [
      ".update-components-text",
      ".feed-shared-text", 
      ".feed-shared-update-v2__description",
      ".update-components-article__description",
      ".feed-shared-article__description"
    ];

    for (const selector of contentSelectors) {
      try {
        const element = await post.$(selector);
        if (element) {
          const text = await element.textContent();
          if (text && text.trim()) {
            return text.trim();
          }
        }
      } catch (e) {
        // continue to next selector
      }
    }

    return "";
  }

  /**
   * extract post timestamp from LinkedIn post with enhanced methods
   */
  async extractTimestamp(post, postId = null, apiResponses = null) {
    try {
      // 优先级1: 检查API响应中是否有准确的时间戳
      if (apiResponses && postId) {
        const apiData = apiResponses.get(postId);
        if (apiData) {
          const timestamp = apiData.createdAt || apiData.postedAt || apiData.publishedAt;
          if (timestamp) {
            logger.info(`⏰ extract timestamp from API: ${timestamp} (source: linkedin-api)`);
            return new Date(timestamp).toISOString();
          }
        }
      }

      // 优先级2: 尝试点击帖子时间链接获取准确时间戳
      let preciseTimestamp = null;
      try {
        const timeLink = await post.$('a[href*="/posts/"], a[href*="/feed/update/"], span[aria-hidden="true"]:has-text("•")');
        if (timeLink) {
          // 检查是否有可点击的时间链接
          const href = await timeLink.getAttribute('href');
          if (href && (href.includes('/posts/') || href.includes('/feed/update/'))) {
            logger.info(`🔗 尝试从帖子链接获取精确时间: ${href}`);
            
            // 从URL中提取时间戳
            const postIdMatch = href.match(/posts\/[^_]+_(\d+)/);
            if (postIdMatch) {
              const postId = postIdMatch[1];
              if (postId.length >= 19) {
                // LinkedIn的完整ID通常是19位，包含时间戳信息
                const possibleTimestamp = parseInt(postId.substring(0, 13));
                if (possibleTimestamp > 1577836800000 && possibleTimestamp < 1893456000000) {
                  preciseTimestamp = new Date(possibleTimestamp).toISOString();
                  logger.info(`⏰ extract timestamp from post URL: ${preciseTimestamp} (source: post-url-id)`);
                }
              }
            }
          }
        }
      } catch (e) {
        logger.debug("尝试从帖子链接提取时间戳失败:", e.message);
      }

      if (preciseTimestamp) {
        return preciseTimestamp;
      }

      // 优先级3: 尝试从帖子的data属性和URL中提取真实时间戳
      const enhancedTimestamp = await post.evaluate(() => {
        const results = {
          dataId: null,
          timeElement: null,
          relativeTime: null,
          postUrl: null
        };

        // 方法1: 从data-id中提取时间戳 (LinkedIn的URN通常包含时间信息)
        const postElement = document.querySelector('[data-id^="urn:li:activity"]');
        if (postElement) {
          const dataId = postElement.getAttribute('data-id');
          results.dataId = dataId;
          
          // 尝试从URN中提取时间戳
          // LinkedIn URN格式通常是: urn:li:activity:数字ID
          // 数字ID的前几位通常包含时间信息
          const urnMatch = dataId.match(/urn:li:activity:(\d+)/);
          if (urnMatch) {
            const activityId = urnMatch[1];
            // LinkedIn的activity ID通常以时间戳开始
            // 尝试解析前13位作为毫秒时间戳
            if (activityId.length >= 13) {
              const possibleTimestamp = parseInt(activityId.substring(0, 13));
              // 检查是否是合理的时间戳（2020年到2030年之间）
              if (possibleTimestamp > 1577836800000 && possibleTimestamp < 1893456000000) {
                results.timeElement = new Date(possibleTimestamp).toISOString();
                console.log('Extracted timestamp from URN:', results.timeElement);
                return results;
              }
            }
          }
        }

        // 方法2: 查找time元素的datetime属性（最准确）
        const timeElements = document.querySelectorAll('time[datetime]');
        for (const timeEl of timeElements) {
          const datetime = timeEl.getAttribute('datetime');
          if (datetime && !datetime.includes('1970') && datetime.includes('T')) {
            results.timeElement = datetime;
            console.log('Found datetime attribute:', datetime);
            return results;
          }
        }

        // 方法3: 查找帖子链接中的时间戳
        const postLinks = Array.from(document.querySelectorAll('a[href*="/posts/"], a[href*="/feed/update/"]'));
        for (const link of postLinks) {
          const href = link.href;
          // LinkedIn帖子URL格式: https://www.linkedin.com/posts/username_activityid
          const postIdMatch = href.match(/posts\/[^_]+_(\d+)/);
          if (postIdMatch) {
            const postId = postIdMatch[1];
            if (postId.length >= 13) {
              const possibleTimestamp = parseInt(postId.substring(0, 13));
              if (possibleTimestamp > 1577836800000 && possibleTimestamp < 1893456000000) {
                results.postUrl = new Date(possibleTimestamp).toISOString();
                console.log('Extracted timestamp from post URL:', results.postUrl);
                return results;
              }
            }
          }
        }

        // 方法4: 作为fallback，获取相对时间文本
        const timeSelectors = [
          '.feed-shared-actor__sub-description span',
          '.update-components-actor__sub-description span',
          '.feed-shared-actor__sub-description a',
          'span[aria-hidden="true"]'
        ];
        
        for (const selector of timeSelectors) {
          const elements = document.querySelectorAll(selector);
          for (const element of elements) {
            const text = element.textContent?.trim() || '';
            if (text && text !== 'Promoted' && (
              text.match(/\d+[smhd]/) || // 1s, 1m, 1h, 1d等
              text.match(/\d+\s*(second|minute|hour|day|week|month)s?\s*ago/i) ||
              text.includes('ago')
            )) {
              results.relativeTime = text;
              console.log('Found relative time:', text);
              break;
            }
          }
          if (results.relativeTime) break;
        }

        return results;
      });

      // 优先级：datetime属性 > URN时间戳 > URL时间戳 > 相对时间
      let finalTimestamp = null;
      let source = 'fallback';

      if (enhancedTimestamp.timeElement) {
        finalTimestamp = enhancedTimestamp.timeElement;
        source = 'datetime-attribute';
      } else if (enhancedTimestamp.postUrl) {
        finalTimestamp = enhancedTimestamp.postUrl;
        source = 'post-url';
      } else if (enhancedTimestamp.relativeTime) {
        // 只有在没有其他选择时才使用相对时间
        finalTimestamp = this.parseLinkedInTimestamp(enhancedTimestamp.relativeTime);
        source = 'relative-time';
      } else {
        finalTimestamp = new Date().toISOString();
        source = 'current-time';
      }

      logger.info(`⏰ extract timestamp: "${enhancedTimestamp.relativeTime || enhancedTimestamp.dataId}" -> ${finalTimestamp} (source: ${source})`);
      return finalTimestamp;
      
    } catch (error) {
      logger.error("❌ error extracting timestamp:", error.message || String(error));
      return new Date().toISOString();
    }
  }

  /**
   * parse LinkedIn timestamp to ISO format
   */
  parseLinkedInTimestamp(timestampText) {
    if (!timestampText) return new Date().toISOString();

    // 如果已经是ISO格式，直接返回
    if (timestampText.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
      return timestampText;
    }

    const now = new Date();
    
    try {
      // 处理相对时间 (如: "2h", "1d", "3w", "2m")
      const relativeMatch = timestampText.match(/(\d+)([hdwm])/);
      if (relativeMatch) {
        const value = parseInt(relativeMatch[1]);
        const unit = relativeMatch[2];
        
        switch (unit) {
          case 'h': // hours
            return new Date(now.getTime() - value * 60 * 60 * 1000).toISOString();
          case 'd': // days
            return new Date(now.getTime() - value * 24 * 60 * 60 * 1000).toISOString();
          case 'w': // weeks
            return new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000).toISOString();
          case 'm': // months (approximate)
            return new Date(now.getTime() - value * 30 * 24 * 60 * 60 * 1000).toISOString();
        }
      }
      
      // 处理英文相对时间 (如: "2 hours ago", "1 day ago")
      const englishMatch = timestampText.match(/(\d+)\s*(hour|day|week|month)s?\s*ago/i);
      if (englishMatch) {
        const value = parseInt(englishMatch[1]);
        const unit = englishMatch[2].toLowerCase();
        
        switch (unit) {
          case 'hour':
            return new Date(now.getTime() - value * 60 * 60 * 1000).toISOString();
          case 'day':
            return new Date(now.getTime() - value * 24 * 60 * 60 * 1000).toISOString();
          case 'week':
            return new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000).toISOString();
          case 'month':
            return new Date(now.getTime() - value * 30 * 24 * 60 * 60 * 1000).toISOString();
        }
      }
      
      // 尝试直接解析日期字符串
      const parsedDate = new Date(timestampText);
      if (!isNaN(parsedDate.getTime())) {
        return parsedDate.toISOString();
      }
      
    } catch (error) {
      logger.error("❌ parse timestamp failed:", error.message || String(error));
    }
    
    // 如果所有方法都失败，返回当前时间
    return now.toISOString();
  }

  /**
   * calculate relevance score based on content analysis
   */
  calculateRelevanceScore(content, author) {
    if (!content) return 0.1;
    
    try {
      let score = 0.5; // base score
      
      // 关键词权重评分
      const keywords = {
        // 高价值关键词
        'real estate': 0.3,
        'property': 0.2,
        'investment': 0.2,
        'market': 0.15,
        'development': 0.15,
        'construction': 0.1,
        'housing': 0.1,
        'commercial': 0.1,
        'residential': 0.1,
        
        // 中等价值关键词
        'business': 0.05,
        'finance': 0.05,
        'economy': 0.05,
        'growth': 0.05,
        'opportunity': 0.05,
        
        // 地理相关
        'vancouver': 0.1,
        'toronto': 0.1,
        'canada': 0.05,
        'bc': 0.05,
        'ontario': 0.05
      };
      
      const lowerContent = content.toLowerCase();
      
      // 计算关键词匹配分数
      for (const [keyword, weight] of Object.entries(keywords)) {
        if (lowerContent.includes(keyword)) {
          score += weight;
        }
      }
      
      // 内容长度评分 (较长的内容通常更有价值)
      if (content.length > 500) score += 0.1;
      else if (content.length > 200) score += 0.05;
      else if (content.length < 50) score -= 0.1;
      
      // 作者权威性评分 (如果作者名包含公司或专业术语)
      if (author) {
        const lowerAuthor = author.toLowerCase();
        const authorKeywords = ['realty', 'real estate', 'property', 'development', 'construction', 'investment'];
        for (const keyword of authorKeywords) {
          if (lowerAuthor.includes(keyword)) {
            score += 0.1;
            break;
          }
        }
      }
      
      // 确保分数在0-1范围内
      score = Math.max(0, Math.min(1, score));
      
      logger.info(`📊 calculate relevance score: ${score.toFixed(3)} (content length: ${content.length}, author: ${author})`);
      
      return Math.round(score * 1000) / 1000; // 保留3位小数
      
    } catch (error) {
      logger.error("❌ error calculating relevance score:", error.message || String(error));
      return 0.5; // 默认分数
    }
  }

  /**
   * extract mentions and linked posts from the post
   */
  async extractMentionsAndLinks(post) {
    try {
      const mentionData = await post.evaluate(() => {
        const mentions = [];
        const linkedPosts = [];

        // 1. 查找所有链接元素
        const allLinks = Array.from(document.querySelectorAll('a[href]'));
        
        for (const link of allLinks) {
          const href = link.href;
          const text = link.textContent?.trim() || '';

          // 2. 识别 LinkedIn 帖子链接
          if (href.includes('linkedin.com/posts/') || 
              href.includes('linkedin.com/feed/update/') ||
              href.includes('linkedin.com/pulse/')) {
            
            linkedPosts.push({
              url: href,
              text: text,
              type: 'linkedin_post'
            });
          }
          
          // 3. 识别用户提及 (@用户名)
          else if ((href.includes('linkedin.com/in/') || href.includes('linkedin.com/company/')) && 
                   (text.startsWith('@') || link.closest('.feed-shared-actor') || text.includes('mentioned'))) {
            
            mentions.push({
              url: href,
              text: text,
              type: 'user_mention',
              username: text.replace('@', '')
            });
          }

          // 4. 识别引用的帖子或评论
          else if (href.includes('linkedin.com') && 
                   (text.includes('原文') || text.includes('See original') || 
                    text.includes('View post') || link.closest('.quoted-post'))) {
            
            linkedPosts.push({
              url: href,
              text: text,
              type: 'quoted_post'
            });
          }
        }

        // 5. 查找reshared/reposted内容
        const resharedElements = Array.from(document.querySelectorAll('[data-test-id*="reshared"], .feed-shared-article, .feed-shared-image'));
        for (const element of resharedElements) {
          const resharedLink = element.querySelector('a[href*="linkedin.com"]');
          if (resharedLink) {
            const href = resharedLink.href;
            if (href.includes('linkedin.com/posts/') || href.includes('linkedin.com/feed/update/')) {
              linkedPosts.push({
                url: href,
                text: resharedLink.textContent?.trim() || '',
                type: 'reshared_post'
              });
            }
          }
        }

        // 6. 在文本内容中查找 @ mentions (即使没有链接)
        const textContent = document.querySelector('.feed-shared-text, .update-components-text')?.textContent || '';
        const atMentions = textContent.match(/@[\w\-\.]+/g) || [];
        
        for (const mention of atMentions) {
          // 避免重复添加已经有链接的mentions
          const alreadyExists = mentions.some(m => m.username === mention.replace('@', ''));
          if (!alreadyExists) {
            mentions.push({
              text: mention,
              type: 'text_mention',
              username: mention.replace('@', '')
            });
          }
        }

        return {
          mentions: mentions,
          linkedPosts: linkedPosts,
          mentionCount: mentions.length,
          linkedPostCount: linkedPosts.length
        };
      });

      // record found mentions and links
      if (mentionData.mentionCount > 0 || mentionData.linkedPostCount > 0) {
        logger.info(`🔗 find ${mentionData.mentionCount} mentions, ${mentionData.linkedPostCount} linked posts`);
        
        // detailed record found content
        mentionData.mentions.forEach(mention => {
          logger.info(`  👤 Mention: ${mention.text} (${mention.type})`);
        });
        
        mentionData.linkedPosts.forEach(linkedPost => {
          logger.info(`  📎 Linked Post: ${linkedPost.text} -> ${linkedPost.url} (${linkedPost.type})`);
        });
      }

      return mentionData;

    } catch (error) {
      logger.error("❌ error extracting mentions and links:", error.message || String(error));
      return {
        mentions: [],
        linkedPosts: [],
        mentionCount: 0,
        linkedPostCount: 0
      };
    }
  }

  /**
   * wait for page to load fully
   */
  async ensurePageLoaded() {
    try {
      // 1. wait for main content to load
      await this.page.waitForSelector('[data-id^="urn:li:activity"]', {
        timeout: 15000,
      });

        // 2. wait for dynamic content to load
      await this.page.waitForTimeout(3000);

      // 3. scroll to load more content
      logger.info("📜 scroll to load more content...");
      for (let i = 0; i < 5; i++) {
        await this.page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
        });
        await this.page.waitForTimeout(2000);
      }

      // 4. scroll to top
      await this.page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await this.page.waitForTimeout(2000);

      logger.info("✅ page content loaded");
    } catch (error) {
      logger.warn("⚠️ page content may not be fully loaded:", error.message);
    }
  }

  async scrapeImprovedPosts(count = 20) {
    try {
      logger.info(`🎯 start improved linkedin scraper, target: ${count} posts`);

      // 拦截LinkedIn的API请求以获取准确的时间戳
      const apiResponses = new Map();
      
      await this.page.route('**/voyager/api/feed/dash/posts**', async route => {
        const response = await route.fetch();
        const responseBody = await response.text();
        
        try {
          const data = JSON.parse(responseBody);
          if (data.included) {
            // LinkedIn API响应包含准确的时间戳信息
            data.included.forEach(item => {
              if (item.createdAt || item.postedAt || item.publishedAt) {
                const entityUrn = item.entityUrn || item.urn;
                if (entityUrn) {
                  apiResponses.set(entityUrn, {
                    createdAt: item.createdAt,
                    postedAt: item.postedAt,
                    publishedAt: item.publishedAt,
                    lastModifiedAt: item.lastModifiedAt
                  });
                }
              }
            });
          }
        } catch (e) {
          // 忽略JSON解析错误
        }
        
        await route.fulfill({ response });
      });

      await this.ensurePageLoaded();

      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      logger.info(`📊 find ${posts.length} posts`);

      const scrapedPosts = [];
      const maxPosts = Math.min(posts.length, count);

      for (let i = 0; i < maxPosts; i++) {
        logger.info(`🔍 process ${i + 1}/${maxPosts} post...`);

        try {
          const post = posts[i];

          // scroll to post position
          await post.scrollIntoViewIfNeeded();
          await this.page.waitForTimeout(1000);

          // get post id
          const postId = await post.getAttribute("data-id") || `post-${Date.now()}-${i}`;

          // extract author info
          const author = await this.extractAuthorInfo(post);

          // extract content
          const content = await this.extractContent(post);

          // extract mentions and linked posts
          const mentionData = await this.extractMentionsAndLinks(post);

          // extract real timestamp from the post (with API data if available)
          const timestamp = await this.extractTimestamp(post, postId, apiResponses);

          // calculate relevance score
          const relevanceScore = this.calculateRelevanceScore(content, author);

          const postData = {
            id: postId,
            author: author,
            content: content,
            timestamp: timestamp,
            relevanceScore: relevanceScore,
            url: this.page.url(),
            extraction_method: "improved",
            extracted_at: new Date().toISOString(),
            // 新增的mention数据
            mentions: mentionData.mentions,
            linkedPosts: mentionData.linkedPosts,
            mentionCount: mentionData.mentionCount,
            linkedPostCount: mentionData.linkedPostCount
          };

          scrapedPosts.push(postData);
          
          const mentionInfo = mentionData.mentionCount > 0 || mentionData.linkedPostCount > 0 
            ? ` [${mentionData.mentionCount} mentions, ${mentionData.linkedPostCount} linked posts]` 
            : '';
          
          logger.info(`✅ success extract: ${author} - ${content.substring(0, 50)}...${mentionInfo} [score: ${relevanceScore}]`);

        } catch (error) {
          logger.error(`❌ process ${i + 1} post failed:`, error.message || String(error));
        }

        // pause after processing a few posts
        if ((i + 1) % 3 === 0) {
          await this.page.waitForTimeout(1500);
        }
      }

      logger.info(`🎉 improved linkedin scraper completed, total ${scrapedPosts.length} posts`);
      return scrapedPosts;
    } catch (error) {
      logger.error("❌ improved linkedin scraper failed:", error.message || String(error));
      throw error;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info("🔒 improved linkedin scraper closed");
    }
  }
}

// save improved linkedin scraper data to database
async function saveImprovedPost(post) {
  const query = `
    INSERT INTO artifacts (
      source, 
      source_id, 
      author, 
      content, 
      posted_at, 
      raw_data, 
      relevance_score,
      status
    ) 
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (source, source_id) 
    DO UPDATE SET 
      author = EXCLUDED.author,
      content = EXCLUDED.content, 
      posted_at = EXCLUDED.posted_at,
      raw_data = EXCLUDED.raw_data,
      relevance_score = EXCLUDED.relevance_score,
      updated_at = NOW()
    RETURNING id
  `;

  const values = [
    "linkedin",
    post.id,
    post.author,
    post.content,
    post.timestamp,
    JSON.stringify(post),
    post.relevanceScore,
    "pending",
  ];

  try {
    const result = await db.pool.query(query, values);
    logger.info(`💾 improved linkedin scraper data saved, id: ${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (err) {
    if (err.code === "23505") {
      logger.info(`📋 data already exists, updated: ${post.author}`);
    } else {
      logger.error(`❌ save data failed: ${err}`);
      throw err;
    }
  }
}

async function main() {
  logger.info("🚀 Starting main function...");
  
  logger.info("📝 Creating scraper instance...");
  const scraper = new ImprovedLinkedInScraper(linkedinConfig);
  logger.info("✅ Scraper instance created successfully");

  try {
    logger.info("🔍 Step 1: Testing database connection...");
    await db.testConnection();
    logger.info("✅ Database connection successful");

    logger.info("🔍 Step 2: Initializing browser...");
    await scraper.init();
    logger.info("✅ Browser initialization successful");

    logger.info("🔍 Step 3: Logging in to LinkedIn...");
    await scraper.loginWithCookieOrCredentials();
    logger.info("✅ LinkedIn login successful");

    logger.info("🔍 Step 4: Scraping LinkedIn posts...");
    const posts = await scraper.scrapeImprovedPosts(20);
    logger.info(`✅ Scraped ${posts.length} posts successfully`);

    logger.info("🔍 Step 5: Saving data to database...");
    for (const post of posts) {
      await saveImprovedPost(post);
    }

    logger.info("✅ improved linkedin scraper task completed!");
  } catch (error) {
    logger.error("❌ improved linkedin scraper task failed:", error.message || String(error));
    logger.error("❌ Error details:", error.stack || 'No stack trace available');
  } finally {
    logger.info("🔄 Cleaning up resources...");
    await scraper.close();
    logger.info("✅ Cleanup completed");
  }
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("script execution failed:", err);
    process.exit(1);
  });
}

module.exports = { ImprovedLinkedInScraper }; 