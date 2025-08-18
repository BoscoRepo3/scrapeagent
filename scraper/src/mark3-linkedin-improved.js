const { chromium } = require("playwright");
const { linkedinConfig } = require("../src/config");
const logger = require("../src/logger");
const db = require("../src/db");
const AntiDetectionManager = require("../src/anti-detection");
const SessionManager = require("../src/session-manager");

class ImprovedLinkedInScraper {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.antiDetection = new AntiDetectionManager();
    this.sessionManager = new SessionManager();
    this.requestCount = 0;
  }

  /**
   * Safe waitForTimeout with page closed detection
   */
  async safeWaitForTimeout(ms, context = "general") {
    try {
      if (this.page && !this.page.isClosed()) {
        // Use human-like delays instead of fixed timing
        const humanDelay = this.antiDetection.getHumanDelay(ms, ms * 0.3);
        await this.page.waitForTimeout(humanDelay);
      } else {
        logger.warn(`⚠️ Skipping wait (${ms}ms) for ${context}: page is closed`);
      }
    } catch (error) {
      logger.warn(`⚠️ Wait timeout failed for ${context}:`, error.message);
      if (this.page && this.page.isClosed()) {
        throw new Error(`Page was closed during ${context} process`);
      }
    }
  }

  async init() {
    try {
      logger.info("🚀 improved linkedin scraper init with anti-detection...");      

      // Initialize session manager
      await this.sessionManager.init();

      // Detect if running in container environment
      const isRailway = !!process.env.RAILWAY_ENVIRONMENT;
      const isDocker = !!process.env.DOCKER_ENV || process.env.DOCKERFILE_PATH || process.env.DOCKER_HOST;
      const isRender = !!process.env.RENDER;
      const isVercel = !!process.env.VERCEL;
      const isContainer = isRailway || isDocker || isRender || isVercel;
      
      const headless = isContainer || process.env.BROWSER_HEADLESS !== "false";
      
      logger.info(`🔍 Container environment: ${isContainer} (Railway: ${isRailway}, Docker: ${isDocker}, Render: ${isRender}, Vercel: ${isVercel}), Headless mode: ${headless}`);
      
      // Get proxy configuration with anti-detection
      const proxyConfig = this.antiDetection.getProxyConfig();
      
      const launchOptions = {
        headless: headless,
        slowMo: isContainer ? 0 : 100,
        timeout: isContainer ? 60000 : 30000,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox', 
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-first-run',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor',
          '--disable-background-timer-throttling',
          '--disable-backgrounding-occluded-windows',
          '--disable-renderer-backgrounding',
          '--disable-features=TranslateUI',
          '--disable-blink-features=AutomationControlled',
          '--no-default-browser-check',
          '--no-first-run',
          '--disable-default-apps',
          '--disable-popup-blocking',
          '--disable-prompt-on-repost',
          '--disable-hang-monitor',
          '--disable-sync',
          '--disable-background-mode',
          '--disable-background-networking',
          '--metrics-recording-only',
          '--no-report-upload',
          '--safebrowsing-disable-auto-update',
          '--disable-component-extensions-with-background-pages'
        ].concat(isContainer ? [
          '--single-process',
          '--no-zygote',
          '--disable-ipc-flooding-protection',
          '--memory-pressure-off',
          '--max_old_space_size=1024'
        ] : [])
      };
      
      // Add proxy if configured
      if (proxyConfig) {
        launchOptions.proxy = proxyConfig;
      }
      
      this.browser = await chromium.launch(launchOptions);

      // Use anti-detection context creation
      this.context = await this.antiDetection.createStealthContext(this.browser);

      this.page = await this.context.newPage();
      
      // Apply stealth techniques
      await this.antiDetection.applyStealthTechniques(this.page);
      
      // Set various timeouts - longer for container environments
      const timeout = isContainer ? 60000 : 45000;
      this.page.setDefaultTimeout(timeout);
      this.page.setDefaultNavigationTimeout(timeout);
      
      // Add request interceptor to track requests
      await this.page.route('**/*', async route => {
        this.requestCount++;
        await this.sessionManager.incrementRequestCount();
        await route.continue();
      });
      
      // Add error handlers to prevent unexpected closure
      this.page.on('pageerror', (error) => {
        logger.warn('⚠️ Page error detected:', error.message);
      });
      
      this.page.on('requestfailed', (request) => {
        logger.warn('⚠️ Request failed:', request.url(), request.failure()?.errorText);
      });

      // Add disconnect handler for Railway environment
      this.page.on('disconnect', () => {
        logger.error('❌ Page disconnected unexpectedly');
      });

      logger.info("✅ improved linkedin scraper init with anti-detection success");
    } catch (error) {
      logger.error("❌ improved linkedin scraper init failed:", error.message || String(error));
      throw error;
    }
  }

  async loginWithCookieOrCredentials() {
    // Try to load existing session first
    const sessionData = await this.sessionManager.loadBestSession();
    
    if (sessionData && sessionData.cookies) {
      try {
        logger.info("🍪 try to login with saved session...");
        
        await this.context.addCookies(sessionData.cookies);

        logger.info("🔄 navigating to LinkedIn feed with cookies...");
        
        await this.page.goto("https://www.linkedin.com/feed/", {
          waitUntil: "domcontentloaded",
          timeout: 45000, // Increased timeout
        });

        logger.info("✅ page navigation completed, checking login status...");
        
        // Safe wait with error handling
        await this.safeWaitForTimeout(1500, "cookie login");
        
        // Enhanced Welcome Back page detection
        const pageStatus = await this.page.evaluate(() => {
          const h1Text = document.querySelector('h1')?.textContent || '';
          const pageTitle = document.title || '';
          const currentUrl = window.location.href;
          
          // Check for Welcome Back text in multiple locations
          const hasWelcomeBackText = h1Text.includes('Welcome Back') || 
                                    h1Text.includes('欢迎回来') ||
                                    pageTitle.includes('Welcome Back') ||
                                    document.body.textContent.includes('Welcome Back');
          
          // Look for account selection elements more specifically
          const accountButtons = Array.from(document.querySelectorAll('button, [role="button"], .account-selector'));
          const hasAccountSelector = accountButtons.some(btn => {
            const text = btn.textContent || '';
            const hasEmail = text.includes('@');
            const hasAccountInfo = text.includes('gmail.com') || text.includes('Sign in using another account');
            return hasEmail || hasAccountInfo;
          });
          
          // Check if we're on login page vs welcome back page
          // Welcome Back page can be at /login URL but still be account selection
          const hasLoginForm = document.querySelector('input[name="session_key"]') !== null ||
                               document.querySelector('input#username') !== null;
          const isLoginPage = hasLoginForm && !hasWelcomeBackText;
          
          console.log('Enhanced page detection:', {    
            h1Text,
            pageTitle,
            currentUrl,
            hasWelcomeBackText,
            hasAccountSelector,
            hasLoginForm,
            isLoginPage,
            accountButtonsFound: accountButtons.length
          });
          
          // If it has Welcome Back text and account selector, it's Welcome Back regardless of URL
          const isWelcomeBack = hasWelcomeBackText && hasAccountSelector;
          
          return {
            isWelcomeBack: isWelcomeBack,
            isLoginPage: isLoginPage,
            hasWelcomeBackText,
            hasAccountSelector,
            accountButtonsCount: accountButtons.length,
            hasLoginForm
          };
        });

        const isWelcomeBackPage = pageStatus.isWelcomeBack;

        if (isWelcomeBackPage) {
          logger.info("🔄 detect welcome back page, try to click first account...");
          
          // 截屏用于调试
          await this.page.screenshot({ path: 'debug-welcome-back.png', fullPage: true });
          logger.info("📸 save welcome back page screenshot: debug-welcome-back.png");
          
          // 等待页面完全加载
          await this.safeWaitForTimeout(1000, "welcome back page loading");
          
          // 尝试多种方法找到并点击第一个账号
          let clickSuccess = false;
          
          // 方法1: 基于截图的精确选择器
          const accountSelectors = [
            // 基于截图中看到的结构 - 包含email的按钮/容器
            'button:has-text("@gmail.com")',
            'div:has-text("@gmail.com"):has-text("Alexander Windsor")',
            '[role="button"]:has-text("@gmail.com")',
            
            // 选择第一个包含email的可点击元素
            'button:has-text("@"):first',
            '[role="button"]:has-text("@"):first',
            
            // 基于用户名的选择器
            'button:has-text("Alexander Windsor")',
            '[role="button"]:has-text("Alexander Windsor")',
            
            // 排除 "Sign in using another account" 的选择器
            'button:not(:has-text("Sign in using another")):has-text("@")',
            '[role="button"]:not(:has-text("Sign in using another")):has-text("@")',
            
            // 更通用的第一个账号选择器
            'div:has-text("@"):not(:has-text("Sign in using another")) button',
            'div:has-text("@"):not(:has-text("Sign in using another")) [role="button"]',
            
            // 通过结构选择第一个账号（排除"another account"选项）
            'button:not(:has-text("another account")):not(:has-text("Join")):first-of-type',
            '[role="button"]:not(:has-text("another account")):not(:has-text("Join")):first-of-type'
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

          // 方法2: 增强的JavaScript方法，基于截图中的结构
          if (!clickSuccess) {
            logger.info("🔄 try to find account with enhanced javascript method...");
            
            clickSuccess = await this.page.evaluate(() => {
              // 首先查找包含"Alexander Windsor"和email的元素
              const findAccountElement = () => {
                const elements = Array.from(document.querySelectorAll('*'));
                
                // 优先查找包含用户名和邮箱的元素
                for (const el of elements) {
                  const text = el.textContent || '';
                  if ((text.includes('Alexander Windsor') || text.includes('@gmail.com')) && 
                      !text.includes('Sign in using another') &&
                      (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.closest('button') || el.closest('[role="button"]'))) {
                    return el;
                  }
                }
                
                // 查找只包含邮箱但不是"another account"的元素
                for (const el of elements) {
                  const text = el.textContent || '';
                  if (text.includes('@') && 
                      !text.includes('Sign in using another') &&
                      !text.includes('Join') &&
                      (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.closest('button') || el.closest('[role="button"]'))) {
                    return el;
                  }
                }
                
                return null;
              };

              const targetElement = findAccountElement();
              if (targetElement) {
                // 找到目标元素后，确定可点击的元素
                let clickableEl = targetElement;
                if (targetElement.tagName !== 'BUTTON' && targetElement.getAttribute('role') !== 'button') {
                  clickableEl = targetElement.closest('button') || targetElement.closest('[role="button"]');
                }
                
                if (clickableEl && clickableEl.offsetParent !== null) {
                  console.log('Found and clicking account element:', clickableEl.textContent?.trim());
                  clickableEl.click();
                  return true;
                }
              }

              // 如果上面都失败，尝试通过位置查找第一个账号（通常在页面上方）
              const buttons = Array.from(document.querySelectorAll('button, [role="button"]'))
                .filter(btn => {
                  const text = btn.textContent?.trim() || '';
                  return !text.includes('Sign in using another') && 
                         !text.includes('Join now') && 
                         text.length > 3 &&
                         btn.offsetParent !== null;
                })
                .sort((a, b) => {
                  // 按Y坐标排序，选择最上面的按钮
                  const rectA = a.getBoundingClientRect();
                  const rectB = b.getBoundingClientRect();
                  return rectA.top - rectB.top;
                });

              if (buttons.length > 0) {
                console.log('Clicking first button by position:', buttons[0].textContent?.trim());
                buttons[0].click();
                return true;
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
          await this.safeWaitForTimeout(1500, "account selection page jump");
        }
        
        // Enhanced login success validation
        await this.safeWaitForTimeout(2000, "post-account-selection validation");
        
        const loginStatus = await this.page.evaluate(() => {
          const currentUrl = window.location.href;
          const h1Text = document.querySelector('h1')?.textContent || '';
          const hasNavBar = document.querySelector('.global-nav') !== null || 
                           document.querySelector('[data-test-id*="nav"]') !== null;
          const hasWelcomeBack = h1Text.includes('Welcome Back') || h1Text.includes('欢迎回来');
          const hasFeed = currentUrl.includes('/feed/') && !hasWelcomeBack;
          
          return {
            isLoggedIn: hasFeed && hasNavBar && !hasWelcomeBack,
            currentUrl: currentUrl,
            h1Text: h1Text,
            hasNavBar: hasNavBar,
            hasWelcomeBack: hasWelcomeBack,
            hasFeed: hasFeed
          };
        });

        logger.info(`🔍 Login validation - URL: ${loginStatus.currentUrl}, HasNavBar: ${loginStatus.hasNavBar}, HasWelcomeBack: ${loginStatus.hasWelcomeBack}`);

        if (loginStatus.isLoggedIn) {
          logger.info("✅ login with saved session success");
          return;
        } else {
          logger.warn("⚠️ session login failed, falling back to username/password");
          logger.warn(`⚠️ Status: hasFeed=${loginStatus.hasFeed}, hasNavBar=${loginStatus.hasNavBar}, hasWelcomeBack=${loginStatus.hasWelcomeBack}`);
        }
        
      } catch (error) {
        logger.warn("⚠️ session login error:", error.message || error.toString() || 'Unknown error');
        logger.info("🔄 falling back to username/password login...");
      }
    }
    
    // Fallback to provided cookie if available
    if (this.config.cookie) {
      try {
        logger.info("🍪 try to login with provided cookie...");
        
        const cookies = JSON.parse(this.config.cookie);
        await this.context.addCookies(cookies);

        logger.info("🔄 navigating to LinkedIn feed with cookies...");
        
        await this.page.goto("https://www.linkedin.com/feed/", {
          waitUntil: "domcontentloaded",
          timeout: 45000,
        });

        logger.info("✅ page navigation completed, checking login status...");
        
        await this.safeWaitForTimeout(1500, "cookie login");
        
        // Check if we landed on Welcome Back page with provided cookie
        const cookiePageStatus = await this.page.evaluate(() => {
          const h1Text = document.querySelector('h1')?.textContent || '';
          const pageTitle = document.title || '';
          const currentUrl = window.location.href;
          
          console.log('Cookie page check:', { h1Text, pageTitle, currentUrl });
          
          const hasWelcomeBackText = h1Text.includes('Welcome Back') || 
                                    h1Text.includes('欢迎回来') ||
                                    pageTitle.includes('Welcome Back') ||
                                    document.body.textContent.includes('Welcome Back');
          
          const accountButtons = Array.from(document.querySelectorAll('button, [role="button"], .account-selector, div'));
          const hasAccountSelector = accountButtons.some(btn => {
            const text = btn.textContent || '';
            const hasEmail = text.includes('@gmail.com') || text.includes('@');
            const hasAccountInfo = text.includes('Alexander Windsor') || text.includes('Sign in using another account');
            console.log('Checking button:', { text: text.substring(0, 50), hasEmail, hasAccountInfo });
            return hasEmail || hasAccountInfo;
          });
          
          // Check if we're on login page vs welcome back page
          // Welcome Back page can be at /login URL but still be account selection
          const hasLoginForm = document.querySelector('input[name="session_key"]') !== null ||
                               document.querySelector('input#username') !== null;
          const isLoginPage = hasLoginForm && !hasWelcomeBackText;
          
          console.log('Page analysis:', {
            hasWelcomeBackText,
            hasAccountSelector,
            hasLoginForm,
            isLoginPage,
            accountButtonsCount: accountButtons.length,
            currentUrl: currentUrl
          });
          
          // If it has Welcome Back text and account selector, it's Welcome Back regardless of URL
          const isWelcomeBack = hasWelcomeBackText && hasAccountSelector;
          
          return {
            isWelcomeBack: isWelcomeBack,
            isLoggedIn: currentUrl.includes('/feed/') && !hasWelcomeBackText && !hasLoginForm,
            hasWelcomeBackText,
            hasAccountSelector,
            isLoginPage,
            hasLoginForm
          };
        });

        // Log the page status for debugging
        logger.info(`🔍 Cookie page status: WelcomeBack=${cookiePageStatus.isWelcomeBack}, LoggedIn=${cookiePageStatus.isLoggedIn}, HasWelcomeText=${cookiePageStatus.hasWelcomeBackText}, HasAccountSelector=${cookiePageStatus.hasAccountSelector}, IsLoginPage=${cookiePageStatus.isLoginPage}`);

        // Handle Welcome Back page for provided cookie
        if (cookiePageStatus.isWelcomeBack) {
          logger.info("🔄 provided cookie led to welcome back page, clicking first account...");
          
          // Use the same account selection logic as above
          let clickSuccess = false;
          const accountSelectors = [
            'button:has-text("@gmail.com")',
            'div:has-text("@gmail.com"):has-text("Alexander Windsor")',
            '[role="button"]:has-text("@gmail.com")',
            'button:has-text("Alexander Windsor")',
            'button:not(:has-text("Sign in using another")):has-text("@")',
          ];

          for (const selector of accountSelectors) {
            try {
              const element = await this.page.$(selector);
              if (element) {
                await element.scrollIntoViewIfNeeded();
                await this.page.waitForTimeout(500);
                await element.click();
                logger.info(`✅ clicked account with selector: ${selector}`);
                clickSuccess = true;
                break;
              }
            } catch (e) {
              continue;
            }
          }

          if (!clickSuccess) {
            // Try JavaScript method for provided cookie
            clickSuccess = await this.page.evaluate(() => {
              const buttons = Array.from(document.querySelectorAll('button, [role="button"]'))
                .filter(btn => {
                  const text = btn.textContent?.trim() || '';
                  return text.includes('@') && !text.includes('Sign in using another') && btn.offsetParent !== null;
                });
              
              if (buttons.length > 0) {
                buttons[0].click();
                return true;
              }
              return false;
            });
          }

          await this.safeWaitForTimeout(2000, "account selection from provided cookie");
        }

        const finalStatus = await this.page.evaluate(() => {
          const currentUrl = window.location.href;
          const hasWelcomeBack = document.querySelector('h1')?.textContent?.includes('Welcome Back');
          return currentUrl.includes('/feed/') && !hasWelcomeBack;
        });

        if (finalStatus) {
          logger.info("✅ login with provided cookie success");
          // Save session after successful login
          const newCookies = await this.context.cookies();
          await this.sessionManager.saveSession(newCookies, this.page.evaluate(() => navigator.userAgent));
          return;
        }
        
      } catch (error) {
        logger.warn("⚠️ provided cookie login error:", error.message || error.toString() || 'Unknown error');
      }
    }

    // Check if we should rotate session before fresh login
    if (this.sessionManager.shouldRotateSession()) {
      logger.info("🔄 Rotating session before fresh login...");
      await this.sessionManager.rotateSession();
      // Add delay between session rotation
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('login'), "session rotation");
    }
    
    // Add human behavior before login
    if (this.page && !this.page.isClosed()) {
      await this.antiDetection.addHumanBehavior(this.page);
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('page_load'), "pre-login behavior");
    }

    // Username/password login with anti-detection
    try {
      logger.info("🔑 try to login with username and password...");
      
      // Check if browser/page is still alive
      if (!this.page || this.page.isClosed()) {
        throw new Error('Page has been closed, cannot proceed with login');
      }
      
      logger.info("🔄 navigating to LinkedIn login page...");
      await this.page.goto("https://www.linkedin.com/login", {
        waitUntil: "domcontentloaded", 
        timeout: 45000,
      });

      logger.info("✅ login page loaded, adding human behavior...");
      await this.antiDetection.addHumanBehavior(this.page);
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('login'), "login page loading");
      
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
      await this.safeWaitForTimeout(500, "username filling");
      
      logger.info("🔄 filling password...");
      await this.page.fill(passwordSelector, this.config.password);
      await this.safeWaitForTimeout(500, "password filling");
      
      logger.info("🔄 clicking submit button...");
      await this.page.click('button[type="submit"]');

      logger.info("⏳ waiting for login to complete...");
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('login'), "login completion");
      
      // Save successful login session
      try {
        const cookies = await this.context.cookies();
        const userAgent = await this.page.evaluate(() => navigator.userAgent);
        await this.sessionManager.saveSession(cookies, userAgent, {
          loginMethod: 'credentials',
          loginTime: new Date().toISOString()
        });
        logger.info("💾 Login session saved successfully");
      } catch (sessionError) {
        logger.warn("⚠️ Failed to save login session:", sessionError.message);
      }
      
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
      // priority 1: check if API response contains accurate timestamp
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

      // priority 2: try to click post time link to get accurate timestamp
      let preciseTimestamp = null;
      try {
        const timeLink = await post.$('a[href*="/posts/"], a[href*="/feed/update/"], span[aria-hidden="true"]:has-text("•")');
        if (timeLink) {
          // check if there is a clickable time link
          const href = await timeLink.getAttribute('href');
          if (href && (href.includes('/posts/') || href.includes('/feed/update/'))) {
            logger.info(`🔗 try to extract timestamp from post link: ${href}`);
            
            // extract timestamp from URL
            const postIdMatch = href.match(/posts\/[^_]+_(\d+)/);
            if (postIdMatch) {
              const postId = postIdMatch[1];
              if (postId.length >= 19) {
                // LinkedIn's full ID usually has 19 digits, including timestamp information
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
        logger.debug("failed to extract timestamp from post link:", e.message);
      }

      if (preciseTimestamp) {
        return preciseTimestamp;
      }

      // priority 3: try to extract real timestamp from post's data attribute and URL
      const enhancedTimestamp = await post.evaluate(() => {
        const results = {
          dataId: null,
          timeElement: null,
          relativeTime: null,
          postUrl: null
        };

        // method 1: extract timestamp from data-id (LinkedIn's URN usually contains timestamp information)
        const postElement = document.querySelector('[data-id^="urn:li:activity"]');
        if (postElement) {
          const dataId = postElement.getAttribute('data-id');
          results.dataId = dataId;
          
          // try to extract timestamp from URN
          // LinkedIn URN format usually is: urn:li:activity:numberID
          // the first few digits of the numberID usually contain timestamp information
          const urnMatch = dataId.match(/urn:li:activity:(\d+)/);
          if (urnMatch) {
            const activityId = urnMatch[1];
            // LinkedIn's activity ID usually starts with timestamp
            // try to parse first 13 digits as milliseconds timestamp
            if (activityId.length >= 13) {
              const possibleTimestamp = parseInt(activityId.substring(0, 13));
              // check if it's a reasonable timestamp (between 2020 and 2030)
              if (possibleTimestamp > 1577836800000 && possibleTimestamp < 1893456000000) {
                results.timeElement = new Date(possibleTimestamp).toISOString();
                console.log('Extracted timestamp from URN:', results.timeElement);
                return results;
              }
            }
          }
        }

        // method 2: find time element's datetime attribute (most accurate)
        const timeElements = document.querySelectorAll('time[datetime]');
        for (const timeEl of timeElements) {
          const datetime = timeEl.getAttribute('datetime');
          if (datetime && !datetime.includes('1970') && datetime.includes('T')) {
            results.timeElement = datetime;
            console.log('Found datetime attribute:', datetime);
            return results;
          }
        }

        // method 3: find timestamp in post link
        const postLinks = Array.from(document.querySelectorAll('a[href*="/posts/"], a[href*="/feed/update/"]'));
        for (const link of postLinks) {
          const href = link.href;
          // LinkedIn post URL format: https://www.linkedin.com/posts/username_activityid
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

        // method 4: as fallback, get relative time text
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
              text.match(/\d+[smhd]/) || // 1s, 1m, 1h, 1d etc.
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

      // priority: datetime attribute > URN timestamp > URL timestamp > relative time
      let finalTimestamp = null;
      let source = 'fallback';

      if (enhancedTimestamp.timeElement) {
        finalTimestamp = enhancedTimestamp.timeElement;
        source = 'datetime-attribute';
      } else if (enhancedTimestamp.postUrl) {
        finalTimestamp = enhancedTimestamp.postUrl;
        source = 'post-url';
      } else if (enhancedTimestamp.relativeTime) {
        // only use relative time if there are no other options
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

    // if already in ISO format, return directly
    if (timestampText.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
      return timestampText;
    }

    const now = new Date();
    
    try {
      // handle relative time (e.g. "2h", "1d", "3w", "2m")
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
      
      // handle English relative time (e.g. "2 hours ago", "1 day ago")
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
      
      // try to parse date string directly
      const parsedDate = new Date(timestampText);
      if (!isNaN(parsedDate.getTime())) {
        return parsedDate.toISOString();
      }
      
    } catch (error) {
      logger.error("❌ parse timestamp failed:", error.message || String(error));
    }
    
    // if all methods fail, return current time
    return now.toISOString();
  }

  /**
   * calculate relevance score based on content analysis
   */
  calculateRelevanceScore(content, author) {
    if (!content) return 0.1;
    
    try {
      let score = 0.5; // base score
      
      // keyword weight score
      const keywords = {
        // high value keywords
        'real estate': 0.3,
        'property': 0.2,
        'investment': 0.2,
        'market': 0.15,
        'development': 0.15,
        'construction': 0.1,
        'housing': 0.1,
        'commercial': 0.1,
        'residential': 0.1,
        
        // medium value keywords
        'business': 0.05,
        'finance': 0.05,
        'economy': 0.05,
        'growth': 0.05,
        'opportunity': 0.05,
        
        // geographic related
        'vancouver': 0.1,
        'toronto': 0.1,
        'canada': 0.05,
        'bc': 0.05,
        'ontario': 0.05
      };
      
      const lowerContent = content.toLowerCase();
      
      // calculate keyword match score
      for (const [keyword, weight] of Object.entries(keywords)) {
        if (lowerContent.includes(keyword)) {
          score += weight;
        }
      }
      
      // content length score (longer content is usually more valuable)
      if (content.length > 500) score += 0.1;
      else if (content.length > 200) score += 0.05;
      else if (content.length < 50) score -= 0.1;
      
      // author authority score (if author name contains company or professional terms)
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
      
      // ensure score is within 0-1 range
      score = Math.max(0, Math.min(1, score));
      
      logger.info(`📊 calculate relevance score: ${score.toFixed(3)} (content length: ${content.length}, author: ${author})`);
      
      return Math.round(score * 1000) / 1000; // keep 3 decimal places
      
    } catch (error) {
      logger.error("❌ error calculating relevance score:", error.message || String(error));
      return 0.5; // default score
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

        // 1. find all link elements
        const allLinks = Array.from(document.querySelectorAll('a[href]'));
        
        for (const link of allLinks) {
          const href = link.href;
          const text = link.textContent?.trim() || '';

          // 2. identify LinkedIn post links
          if (href.includes('linkedin.com/posts/') || 
              href.includes('linkedin.com/feed/update/') ||
              href.includes('linkedin.com/pulse/')) {
            
            linkedPosts.push({
              url: href,
              text: text,
              type: 'linkedin_post'
            });
          }
          
          // 3. identify user mentions (@username)
          else if ((href.includes('linkedin.com/in/') || href.includes('linkedin.com/company/')) && 
                   (text.startsWith('@') || link.closest('.feed-shared-actor') || text.includes('mentioned'))) {
            
            mentions.push({
              url: href,
              text: text,
              type: 'user_mention',
              username: text.replace('@', '')
            });
          }

          // 4. identify quoted posts or comments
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

        // 5. find reshared/reposted content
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

        // 6. find @ mentions in text content (even if no link)
        const textContent = document.querySelector('.feed-shared-text, .update-components-text')?.textContent || '';
        const atMentions = textContent.match(/@[\w\-\.]+/g) || [];
        
        for (const mention of atMentions) {
          // avoid adding duplicate mentions with existing links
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

      // 2. wait for dynamic content to load with human-like delay
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('page_load'), "dynamic content loading");

      // 3. scroll to load more content with human-like behavior
      logger.info("📜 scroll to load more content with human behavior...");
      
      for (let i = 0; i < 5; i++) {
        // Add random mouse movement before scrolling
        await this.antiDetection.addHumanBehavior(this.page);
        
        // Scroll with varying amounts and speeds
        const scrollAmount = Math.random() * 500 + 300;
        await this.page.evaluate((amount) => {
          window.scrollBy(0, amount);
        }, scrollAmount);
        
        // Variable delays between scrolls
        await this.safeWaitForTimeout(await this.antiDetection.smartDelay('scroll'), "content scrolling");
      }

      // 4. scroll to top with human-like movement
      await this.page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      await this.safeWaitForTimeout(await this.antiDetection.smartDelay('scroll'), "scroll to top");

      logger.info("✅ page content loaded with human-like behavior");
    } catch (error) {
      logger.warn("⚠️ page content may not be fully loaded:", error.message);
    }
  }

  async scrapeImprovedPosts(count = 20) {
    try {
      logger.info(`🎯 start improved linkedin scraper, target: ${count} posts`);

      // intercept LinkedIn API requests to get accurate timestamps
      const apiResponses = new Map();
      
      await this.page.route('**/voyager/api/feed/dash/posts**', async route => {
        const response = await route.fetch();
        const responseBody = await response.text();
        
        try {
          const data = JSON.parse(responseBody);
          if (data.included) {
            // LinkedIn API response contains accurate timestamp information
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
          // ignore JSON parsing errors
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

        // Check if session needs rotation
        if (this.sessionManager.shouldRotateSession()) {
          logger.info("🔄 Session rotation needed, pausing scraping...");
          const strategy = this.sessionManager.getRotationStrategy();
          logger.info(`🕰️ Waiting ${Math.floor(strategy.delay / 1000 / 60)} minutes for ${strategy.reason}`);
          
          await this.safeWaitForTimeout(strategy.delay, "session rotation delay");
          await this.sessionManager.rotateSession();
          
          // Re-login with new session if available
          await this.loginWithCookieOrCredentials();
        }

        try {
          const post = posts[i];

          // Add human behavior before processing post
          await this.antiDetection.addHumanBehavior(this.page);
          
          // scroll to post position with smooth behavior
          await post.scrollIntoViewIfNeeded();
          await this.safeWaitForTimeout(await this.antiDetection.smartDelay('post_extraction'), "post positioning");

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
            // new mention data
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
          
          // Add longer delay on errors to avoid triggering rate limits
          await this.safeWaitForTimeout(await this.antiDetection.smartDelay('default') * 2, "error recovery");
        }

        // Intelligent pausing with varying intervals
        const pauseInterval = Math.random() > 0.7 ? 2 : 3; // Vary between every 2-3 posts
        if ((i + 1) % pauseInterval === 0) {
          const pauseDelay = await this.antiDetection.smartDelay('between_posts');
          logger.debug(`⏸️ Pausing for ${Math.floor(pauseDelay / 1000)}s after ${i + 1} posts`);
          await this.safeWaitForTimeout(pauseDelay, "batch processing pause");
          
          // Add occasional longer breaks
          if ((i + 1) % 10 === 0) {
            const longPause = this.antiDetection.getHumanDelay(15000, 10000);
            logger.info(`😴 Taking extended break: ${Math.floor(longPause / 1000)}s after ${i + 1} posts`);
            await this.safeWaitForTimeout(longPause, "extended break");
          }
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