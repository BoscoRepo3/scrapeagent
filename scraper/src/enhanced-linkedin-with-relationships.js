const { chromium } = require("playwright");
const { linkedinConfig } = require("../src/config");
const logger = require("../src/logger");
const db = require("../src/db");

class EnhancedLinkedInScraperWithRelationships {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.maxDepth = 2; // 最大关系深度
    this.processedUrls = new Set(); // 已处理的URL
    this.scrapedPosts = new Map(); // 存储已抓取的帖子ID映射
  }

  getCloudflareWorkerUrl() {
    // Check for Cloudflare Worker proxy URL
    return process.env.CLOUDFLARE_WORKER_URL || process.env.CF_WORKER_URL;
  }

  async setupCloudflareWorkerProxy(workerUrl) {
    logger.info("🔧 设置Cloudflare Worker代理拦截...");
    
    // Intercept requests and route through Cloudflare Worker
    await this.page.route('**/*', async (route) => {
      const request = route.request();
      const requestUrl = request.url();
      
      // Only proxy LinkedIn requests to avoid issues with other resources
      if (requestUrl.includes('linkedin.com')) {
        const proxyUrl = `${workerUrl}?url=${encodeURIComponent(requestUrl)}`;
        logger.debug(`🌐 代理请求: ${requestUrl}`);
        
        try {
          const response = await fetch(proxyUrl, {
            method: request.method(),
            headers: request.headers(),
            body: request.postData()
          });
          
          const body = await response.text();
          const responseHeaders = {};
          response.headers.forEach((value, key) => {
            responseHeaders[key] = value;
          });
          
          route.fulfill({
            status: response.status,
            headers: responseHeaders,
            body: body
          });
        } catch (error) {
          logger.warn(`⚠️ 代理请求失败: ${error.message}`);
          route.continue();
        }
      } else {
        route.continue();
      }
    });
    
    logger.info("✅ Cloudflare Worker代理已设置");
  }

  async init() {
    try {
      logger.info("🚀 启动增强版LinkedIn爬虫（含关联关系）...");

      // Enable headless mode for production/Railway deployment
      const headless = process.env.NODE_ENV === 'production' || 
                      process.env.RAILWAY_ENVIRONMENT || 
                      process.env.BROWSER_HEADLESS === 'true';

      // Check for Cloudflare Worker proxy configuration
      const cloudflareWorkerUrl = this.getCloudflareWorkerUrl();
      if (cloudflareWorkerUrl) {
        logger.info("🛡️ 使用Cloudflare Worker代理连接...");
        logger.info(`🔗 Worker URL: ${cloudflareWorkerUrl}`);
      } else {
        logger.warn("⚠️ 未配置Cloudflare Worker代理 - LinkedIn可能会阻止云服务器IP");
      }

      const launchOptions = {
        headless: headless,
        slowMo: 200,
      };

      // Add Railway-specific arguments when headless
      if (headless) {
        launchOptions.args = [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu'
        ];
        logger.info("🖥️ 运行在无头模式 (生产环境)");
      }

      this.browser = await chromium.launch(launchOptions);

      const contextOptions = {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 800 },
      };

      this.context = await this.browser.newContext(contextOptions);

      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);

      // Set up Cloudflare Worker proxy if configured
      if (cloudflareWorkerUrl) {
        await this.setupCloudflareWorkerProxy(cloudflareWorkerUrl);
      }

      logger.info("✅ 增强版LinkedIn爬虫初始化成功");
    } catch (error) {
      logger.error("❌ 增强版LinkedIn爬虫初始化失败:", error);
      throw error;
    }
  }

  async login() {
    try {
      if (this.config.cookie) {
        logger.info("🍪 使用Cookie登录...");
        try {
          // Clean up the cookie string in case Railway adds extra characters
          let cleanCookie = this.config.cookie.trim();
          
          // Remove leading equals sign and spaces that Railway might add
          if (cleanCookie.startsWith('= ')) {
            cleanCookie = cleanCookie.substring(2);
            logger.info("🧹 检测到Railway格式问题，已清理Cookie字符串");
          } else if (cleanCookie.startsWith('=')) {
            cleanCookie = cleanCookie.substring(1);
            logger.info("🧹 检测到格式问题，已清理Cookie字符串");
          }
          
          const cookies = JSON.parse(cleanCookie);
          await this.context.addCookies(cookies);
          logger.info("✅ Cookie已成功加载");
        } catch (cookieError) {
          logger.warn("⚠️ Cookie格式错误，将跳过Cookie登录:", cookieError.message);
          logger.info("🔄 继续使用用户名密码登录...");
        }
      }

      // 如果没有有效的Cookie，尝试用户名密码登录
      let needsLogin = !this.config.cookie;
      
      if (needsLogin && this.config.username && this.config.password) {
        logger.info("🔑 尝试用户名密码登录...");
        await this.page.goto("https://www.linkedin.com/login", {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        
        await this.page.waitForTimeout(2000);
        
        try {
          // 填写用户名
          await this.page.fill('#username', this.config.username);
          await this.page.waitForTimeout(1000);
          
          // 填写密码
          await this.page.fill('#password', this.config.password);
          await this.page.waitForTimeout(1000);
          
          // 点击登录按钮
          await this.page.click('button[type="submit"]');
          await this.page.waitForTimeout(3000);
          
          logger.info("✅ 用户名密码登录请求已发送");
        } catch (loginError) {
          logger.warn("⚠️ 用户名密码登录失败:", loginError.message);
        }
      }

      await this.page.goto("https://www.linkedin.com/feed/", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.page.waitForTimeout(3000);

      // 检测是否在 "Welcome Back" 页面 - 使用CSP安全的方法
      let isWelcomeBackPage = false;
      try {
        const h1Element = await this.page.$('h1');
        const h1Text = h1Element ? await h1Element.textContent() : '';
        const hasWelcomeBackText = h1Text.includes('Welcome Back') || h1Text.includes('欢迎回来');
        
        const accountSelectors = [
          '[data-test-id*="account"]',
          '.account-selector', 
          'button[type="button"]'
        ];
        
        let hasAccountSelector = false;
        for (const selector of accountSelectors) {
          const element = await this.page.$(selector);
          if (element) {
            hasAccountSelector = true;
            break;
          }
        }
        
        isWelcomeBackPage = hasWelcomeBackText && hasAccountSelector;
        
        logger.info('检测页面状态:', {
          h1Text,
          hasWelcomeBackText,
          hasAccountSelector,
          url: this.page.url()
        });
      } catch (error) {
        logger.warn("页面状态检测失败:", error.message);
        isWelcomeBackPage = false;
      }

      if (isWelcomeBackPage) {
        logger.info("🔄 检测到 Welcome Back 页面，尝试点击第一个账号...");
        
        // 截屏用于调试
        await this.page.screenshot({ path: 'debug-enhanced-welcome-back.png', fullPage: true });
        logger.info("📸 已保存 Welcome Back 页面截图: debug-enhanced-welcome-back.png");
        
        // 等待页面完全加载
        await this.page.waitForTimeout(2000);
        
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
              logger.info(`🎯 找到账号按钮: "${text}" (选择器: ${selector})`);
              
              // 确保元素可见并可点击
              await element.scrollIntoViewIfNeeded();
              await this.page.waitForTimeout(500);
              
              await element.click();
              logger.info(`✅ 成功点击第一个账号 (选择器: ${selector})`);
              clickSuccess = true;
              break;
            }
          } catch (e) {
            logger.debug(`尝试选择器 ${selector} 失败: ${e.message}`);
          }
        }

        // 方法2: 如果上面的选择器都失败，使用CSP安全的方法查找包含邮箱的元素
        if (!clickSuccess) {
          logger.info("🔄 尝试查找包含邮箱的按钮...");
          
          try {
            // 使用CSP安全的方法查找邮箱相关按钮
            const emailSelectors = [
              'button:has-text("@gmail.com")',
              'button:has-text("@")',
              '[role="button"]:has-text("@gmail.com")',
              '[role="button"]:has-text("@")'
            ];
            
            for (const selector of emailSelectors) {
              try {
                const element = await this.page.$(selector);
                if (element) {
                  const text = await element.textContent();
                  if (text && text.includes('@')) {
                    logger.info(`🎯 找到邮箱按钮: "${text}"`);
                    await element.scrollIntoViewIfNeeded();
                    await this.page.waitForTimeout(500);
                    await element.click();
                    logger.info('✅ 成功点击邮箱按钮');
                    clickSuccess = true;
                    break;
                  }
                }
              } catch (e) {
                continue;
              }
            }
          } catch (error) {
            logger.warn("查找邮箱按钮失败:", error.message);
          }
        }

        // 方法3: 尝试点击第一个看起来合适的按钮
        if (!clickSuccess) {
          logger.info("🔄 尝试查找第一个合适的按钮...");
          
          try {
            const buttonElements = await this.page.$$('button, [role="button"]');
            for (const button of buttonElements) {
              try {
                const text = await button.textContent();
                if (text && 
                    !text.includes('Sign in with another') && 
                    !text.includes('Join now') && 
                    !text.includes('更多') &&
                    !text.includes('More') &&
                    text.trim().length > 5) {
                  
                  const isVisible = await button.isVisible();
                  if (isVisible) {
                    logger.info(`🎯 尝试点击按钮: "${text}"`);
                    await button.scrollIntoViewIfNeeded();
                    await this.page.waitForTimeout(500);
                    await button.click();
                    logger.info('✅ 成功点击按钮');
                    clickSuccess = true;
                    break;
                  }
                }
              } catch (e) {
                continue;
              }
            }
          } catch (error) {
            logger.warn("查找合适按钮失败:", error.message);
          }
        }

        if (!clickSuccess) {
          logger.warn("⚠️ 无法自动点击第一个账号，可能需要手动操作或页面结构已改变");
          
          // 列出页面上所有的按钮用于调试 - 使用CSP安全的方法
          try {
            const buttonElements = await this.page.$$('button, [role="button"]');
            const buttonTexts = [];
            for (const button of buttonElements.slice(0, 10)) { // 只显示前10个
              try {
                const text = await button.textContent();
                if (text && text.trim()) {
                  buttonTexts.push(text.trim());
                }
              } catch (e) {
                continue;
              }
            }
            logger.info("📋 页面上的按钮:", buttonTexts);
          } catch (error) {
            logger.warn("获取按钮列表失败:", error.message);
          }
        }

        // 等待页面跳转
        await this.page.waitForTimeout(3000);
      }

      await this.page.waitForTimeout(2000);

      // 验证是否真正登录
      const isLoggedIn = await this.verifyLogin();
      
      if (isLoggedIn) {
        logger.info("✅ 登录成功 - 已验证");
      } else {
        logger.warn("⚠️ 登录验证失败，尝试手动登录流程");
        await this.manualLogin();
        
        // 再次验证登录状态
        const finalLoginCheck = await this.verifyLogin();
        if (!finalLoginCheck) {
          logger.warn("⚠️ 最终登录验证失败，但继续执行抓取任务");
          logger.info("💡 提示：部分功能可能受限，建议检查LinkedIn凭证");
        }
      }
    } catch (error) {
      logger.error("❌ 登录失败:", error);
      throw error;
    }
  }

  async verifyLogin() {
    try {
      // 检查是否还在 Welcome Back 页面
      const isWelcomeBackPage = await this.page.evaluate(() => {
        const h1Text = document.querySelector('h1')?.textContent || '';
        return h1Text.includes('Welcome Back') || h1Text.includes('欢迎回来');
      });

      if (isWelcomeBackPage) {
        logger.warn("⚠️ 仍在 Welcome Back 页面，登录未完成");
        return false;
      }

      // 检查是否存在登录后才有的元素
      const loggedInIndicators = [
        '.global-nav__me-photo', // 用户头像
        '[data-control-name="identity_welcome_message"]', // 欢迎消息
        '.feed-identity-module', // 身份模块
        '.global-nav__me', // 我的菜单
        '.feed-shared-update-v2' // 帖子内容
      ];

      for (const selector of loggedInIndicators) {
        const element = await this.page.$(selector);
        if (element) {
          logger.info(`✅ 找到登录指示器: ${selector}`);
          return true;
        }
      }

      // 检查是否存在登录页面元素
      const loginIndicators = [
        'input[name="session_key"]', // 邮箱输入框
        'input[name="session_password"]', // 密码输入框
        '.login__form', // 登录表单
        '[data-test-id="login-form"]' // 登录表单测试ID
      ];

      for (const selector of loginIndicators) {
        const element = await this.page.$(selector);
        if (element) {
          logger.warn(`⚠️ 发现登录页面元素: ${selector}`);
          return false;
        }
      }

      // 截图保存当前页面状态
      await this.page.screenshot({ path: 'enhanced-login-verification.png' });
      logger.info("📸 保存登录验证截图: enhanced-login-verification.png");

      return false;
    } catch (error) {
      logger.error("❌ 登录验证失败:", error);
      return false;
    }
  }

  async manualLogin() {
    try {
      logger.info("🔐 等待手动登录或自动登录完成...");
      
      // 在生产环境中，如果没有有效的Cookie，直接跳过手动登录
      if (process.env.NODE_ENV === 'production') {
        logger.warn("⚠️ 生产环境无法进行手动登录，将跳过此步骤");
        logger.info("💡 建议检查Cookie配置或使用有效的LinkedIn凭证");
        return;
      }
      
      // 开发环境下尝试等待登录完成
      logger.info("请在浏览器中手动登录LinkedIn...");
      
      // 使用更可靠的waitForSelector方法，避免CSP问题
      const loginSelectors = [
        '.global-nav__me-photo',        // 用户头像
        '.feed-identity-module',        // 动态页面身份模块
        '.feed-shared-update-v2',       // 动态更新
        '[data-test-id="nav-member-photo"]', // 导航栏用户照片
        '.feed-container-theme'         // 动态容器
      ];
      
      let loginSuccess = false;
      const timeout = 60000; // 1分钟超时，减少等待时间
      
      for (const selector of loginSelectors) {
        try {
          await this.page.waitForSelector(selector, { timeout: timeout / loginSelectors.length });
          logger.info(`✅ 检测到登录成功标识: ${selector}`);
          loginSuccess = true;
          break;
        } catch (error) {
          // 继续尝试下一个选择器
          continue;
        }
      }
      
      if (loginSuccess) {
        logger.info("✅ 手动登录成功！");
      } else {
        logger.warn("⚠️ 未能确认登录状态，但继续执行...");
      }
      
    } catch (error) {
      logger.error("❌ 手动登录过程中出现错误:", error);
      logger.warn("⚠️ 将继续执行，但可能会遇到登录相关问题");
    }
  }

  async scrapeLinkedInPosts() {
    try {
      logger.info("🎯 开始抓取LinkedIn帖子（含关联关系）...");

      await this.page.goto("https://www.linkedin.com/feed/", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.page.waitForTimeout(10000); // 增加等待时间

      // 滚动加载更多帖子
      await this.scrollAndLoadPosts();

      // 尝试多种选择器来获取帖子元素
      let posts = await this.page.$$('[data-id^="urn:li:activity"]');
      
      if (posts.length === 0) {
        logger.info("🔍 尝试备选帖子选择器...");
        posts = await this.page.$$('.feed-shared-update-v2, .update-components-update-v2, .feed-shared-article');
      }
      
      if (posts.length === 0) {
        logger.info("🔍 尝试更通用的帖子选择器...");
        posts = await this.page.$$('[data-urn*="urn:li:activity"], [data-activity-urn], .artdeco-card');
      }
      
      logger.info(`📊 发现 ${posts.length} 个帖子`);

      let successCount = 0;
      let relationshipCount = 0;

      for (let i = 0; i < posts.length; i++) {
        try {
          const post = posts[i];
          logger.info(`🔍 处理第 ${i + 1}/${posts.length} 个帖子...`);

          // 1. 提取基本帖子数据（使用improved版本的逻辑）
          const postData = await this.extractPostData(post, i);
          
          if (postData) {
            // 2. 保存帖子到数据库
            const savedPostId = await this.savePost(postData);
            
            if (savedPostId) {
              this.scrapedPosts.set(postData.id, savedPostId);
              successCount++;

              // 3. 提取并处理关联关系
              const relationships = await this.extractRelationships(post, postData);
              
              if (relationships.length > 0) {
                relationshipCount += relationships.length;
                
                // 4. 处理每个关联关系
                for (const relationship of relationships) {
                  await this.processRelationship(savedPostId, postData.id, relationship);
                }
              }
            }
          }

          // 避免请求过快
          await this.page.waitForTimeout(1000);

        } catch (error) {
          logger.error(`❌ 处理第 ${i + 1} 个帖子失败:`, error);
        }
      }

      logger.info(`✅ 抓取完成！成功: ${successCount}个帖子, 发现: ${relationshipCount}个关联关系`);
      return { successCount, relationshipCount };

    } catch (error) {
      logger.error("❌ 抓取LinkedIn帖子失败:", error);
      throw error;
    }
  }

  async scrollAndLoadPosts() {
    logger.info("📜 滚动加载更多帖子...");
    
    for (let i = 0; i < 8; i++) { // 增加滚动次数
      logger.info(`📜 第 ${i + 1}/8 次滚动...`);
      
      await this.page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await this.page.waitForTimeout(5000); // 增加等待时间
      
      // 检查是否有"显示更多"按钮
      const showMoreButton = await this.page.$('button[aria-label*="显示更多"], button[aria-label*="Show more"]');
      if (showMoreButton) {
        try {
          logger.info("🔘 点击显示更多按钮...");
          await showMoreButton.click();
          await this.page.waitForTimeout(3000);
        } catch (error) {
          logger.warn("点击显示更多按钮失败:", error);
        }
      }
      
      // 截图保存当前状态（调试用）
      if (i % 2 === 0) {
        await this.page.screenshot({ path: `debug-scroll-${i + 1}.png` });
        logger.info(`📸 保存截图: debug-scroll-${i + 1}.png`);
      }
    }
  }

  async extractPostData(post, index) {
    try {
      // 获取帖子ID - 尝试多种方法
      let postId = await post.getAttribute("data-id");
      
      if (!postId) {
        postId = await post.getAttribute("data-urn");
      }
      
      if (!postId) {
        postId = await post.getAttribute("data-activity-urn");
      }
      
      if (!postId) {
        // 生成一个临时ID
        postId = `temp-${Date.now()}-${index}`;
        logger.info(`📝 生成临时ID: ${postId}`);
      }

      // 多重策略提取作者（使用improved版本的逻辑）
      const author = await this.extractAuthorWithFallback(post);
      
      // 提取内容
      const content = await this.extractContent(post);
      
      // 提取时间戳
      const timestamp = await this.extractTimestamp(post);
      
      // 提取互动统计
      const engagement = await this.extractEngagement(post);

      return {
        id: postId,
        author: author,
        content: content,
        timestamp: timestamp,
        likes: engagement.likes,
        comments: engagement.comments,
        shares: engagement.shares,
        url: `https://www.linkedin.com/feed/update/${postId}/`,
        extraction_method: "enhanced_with_relationships"
      };

    } catch (error) {
      logger.error(`提取第 ${index + 1} 个帖子数据失败:`, error);
      return null;
    }
  }

  async extractAuthorWithFallback(post) {
    // 多重备选策略提取作者（从improved版本复制）
    const authorSelectors = [
      '.update-components-actor__title .visually-hidden',
      '.update-components-actor__title span[aria-hidden="true"]',
      '.update-components-actor__title a span[aria-hidden="true"]',
      '.update-components-actor__title',
      '.feed-shared-actor__name',
      '.feed-shared-actor__title',
      '[data-control-name="actor"] span[aria-hidden="true"]',
      '.actor-name',
      '.update-components-actor span:first-child'
    ];

    for (const selector of authorSelectors) {
      try {
        const authorEl = await post.$(selector);
        if (authorEl) {
          let authorText = await authorEl.textContent();
          if (authorText && authorText.trim()) {
            // 清理作者名称
            authorText = this.cleanAuthorName(authorText.trim());
            if (authorText && authorText !== 'LinkedIn' && !authorText.includes('•')) {
              logger.info(`✅ 使用选择器 "${selector}" 提取作者: ${authorText}`);
              return authorText;
            }
          }
        }
      } catch (error) {
        continue;
      }
    }

    // JavaScript fallback方法
    try {
      const authorText = await post.evaluate(() => {
        const actorElements = [
          ...document.querySelectorAll('.update-components-actor__title *'),
          ...document.querySelectorAll('.feed-shared-actor__name *'),
          ...document.querySelectorAll('[data-control-name="actor"] *')
        ];
        
        for (const el of actorElements) {
          const text = el.textContent?.trim();
          if (text && text.length > 2 && text.length < 100 && 
              !text.includes('•') && !text.includes('LinkedIn') && 
              !text.includes('关注') && !text.includes('Follow')) {
            return text;
          }
        }
        return null;
      });

      if (authorText) {
        const cleanedAuthor = this.cleanAuthorName(authorText);
        if (cleanedAuthor) {
          logger.info(`✅ 使用JavaScript fallback提取作者: ${cleanedAuthor}`);
          return cleanedAuthor;
        }
      }
    } catch (error) {
      logger.warn("JavaScript fallback提取作者失败:", error);
    }

    logger.warn("⚠️ 所有方法都无法提取作者，使用默认值");
    return "Unknown Author";
  }

  cleanAuthorName(name) {
    if (!name) return null;
    
    // 移除重复文本 (如 "CNBCCNBC" -> "CNBC")
    const words = name.split(/\s+/);
    const uniqueWords = [];
    let lastWord = '';
    
    for (const word of words) {
      if (word !== lastWord && !word.includes('•') && word !== '3rd+') {
        uniqueWords.push(word);
        lastWord = word;
      }
    }
    
    let cleaned = uniqueWords.join(' ').trim();
    
    // 移除LinkedIn特有的标识
    cleaned = cleaned.replace(/\s*•\s*3rd\+?\s*/g, '');
    cleaned = cleaned.replace(/\s*•\s*\d+[a-z]*\s*/g, '');
    cleaned = cleaned.replace(/^\s*•\s*/, '');
    
    return cleaned.trim() || null;
  }

  async extractContent(post) {
    const contentSelectors = [
      '.update-components-text',
      '.feed-shared-text',
      '.feed-shared-update-v2__description',
      '[data-test-id="main-feed-activity-card"] .break-words'
    ];

    for (const selector of contentSelectors) {
      try {
        const contentEl = await post.$(selector);
        if (contentEl) {
          const content = await contentEl.textContent();
          if (content && content.trim()) {
            return content.trim();
          }
        }
      } catch (error) {
        continue;
      }
    }

    return "";
  }

  async extractTimestamp(post) {
    try {
      const timeEl = await post.$('time, .update-components-actor__sub-description time, [data-test-id="main-feed-activity-card"] time');
      if (timeEl) {
        const datetime = await timeEl.getAttribute('datetime');
        if (datetime) {
          return new Date(datetime).toISOString();
        }
      }
    } catch (error) {
      logger.warn("提取时间戳失败:", error);
    }
    
    return new Date().toISOString();
  }

  async extractEngagement(post) {
    const engagement = { likes: 0, comments: 0, shares: 0 };

    try {
      // 提取点赞数
      const likeEl = await post.$('.social-counts-reactions__count, [data-test-id="social-action-counts"] button:first-child');
      if (likeEl) {
        const likeText = await likeEl.textContent();
        engagement.likes = this.parseEngagementNumber(likeText);
      }

      // 提取评论数
      const commentEl = await post.$('[data-control-name="comments"] .social-counts__count, [data-test-id="social-action-counts"] button:nth-child(2)');
      if (commentEl) {
        const commentText = await commentEl.textContent();
        engagement.comments = this.parseEngagementNumber(commentText);
      }

      // 提取分享数
      const shareEl = await post.$('[data-control-name="share"] .social-counts__count, [data-test-id="social-action-counts"] button:last-child');
      if (shareEl) {
        const shareText = await shareEl.textContent();
        engagement.shares = this.parseEngagementNumber(shareText);
      }
    } catch (error) {
      logger.warn("提取互动数据失败:", error);
    }

    return engagement;
  }

  parseEngagementNumber(text) {
    if (!text) return 0;
    const match = text.match(/(\d+(?:,\d+)*)/);
    return match ? parseInt(match[1].replace(/,/g, '')) : 0;
  }

  // ===== 关联关系提取功能 =====

  async extractRelationships(post, postData) {
    const relationships = [];

    try {
      // 1. 提取LinkedIn帖子链接
      const postLinks = await this.extractLinkedInPostLinks(post);
      relationships.push(...postLinks);

      // 2. 提取用户提到 (@mentions)
      const mentions = await this.extractUserMentions(post);
      relationships.push(...mentions);

      // 3. 提取引用的帖子
      const quotes = await this.extractQuotedPosts(post);
      relationships.push(...quotes);

      // 4. 提取回复关系
      const replies = await this.extractReplyRelationships(post);
      relationships.push(...replies);

      if (relationships.length > 0) {
        logger.info(`🔗 在帖子 ${postData.author} 中发现 ${relationships.length} 个关联关系`);
      }

      return relationships;

    } catch (error) {
      logger.error("❌ 提取关联关系失败:", error);
      return [];
    }
  }

  async extractLinkedInPostLinks(post) {
    const links = [];

    try {
      const linkElements = await post.$$('a[href*="linkedin.com"]');

      for (const linkEl of linkElements) {
        const href = await linkEl.getAttribute('href');
        const text = await linkEl.textContent();

        if (href && this.isLinkedInPostUrl(href)) {
          const context = await this.getContextAroundElement(linkEl);

          links.push({
            type: 'linked',
            url: href,
            text: text?.trim() || '',
            context: context,
            extraction_method: 'css_selector',
            confidence: 0.9
          });

          logger.info(`🔗 发现LinkedIn帖子链接: ${href}`);
        }
      }
    } catch (error) {
      logger.error("提取LinkedIn帖子链接失败:", error);
    }

    return links;
  }

  async extractUserMentions(post) {
    const mentions = [];

    try {
      const mentionElements = await post.$$('a[href*="/in/"], a[href*="/company/"]');

      for (const mentionEl of mentionElements) {
        const href = await mentionEl.getAttribute('href');
        const text = await mentionEl.textContent();

        if (href && (text?.startsWith('@') || href.includes('/in/'))) {
          const context = await this.getContextAroundElement(mentionEl);
          const username = this.extractUsernameFromUrl(href);

          mentions.push({
            type: 'mentioned',
            url: href,
            text: text?.trim() || '',
            mentioned_user: username,
            context: context,
            extraction_method: 'css_selector',
            confidence: 0.8
          });

          logger.info(`👤 发现用户提到: ${username}`);
        }
      }
    } catch (error) {
      logger.error("提取用户提到失败:", error);
    }

    return mentions;
  }

  async extractQuotedPosts(post) {
    const quotes = [];

    try {
      const quoteElements = await post.$$('.feed-shared-article, .feed-shared-update-v2, .feed-shared-external-article');

      for (const quoteEl of quoteElements) {
        const linkEl = await quoteEl.$('a[href*="linkedin.com/posts"], a[href*="linkedin.com/feed/update"]');
        if (linkEl) {
          const href = await linkEl.getAttribute('href');
          const text = await quoteEl.textContent();

          quotes.push({
            type: 'quoted',
            url: href,
            text: text?.trim().substring(0, 200) + '...' || '',
            context: 'quoted_content',
            extraction_method: 'css_selector',
            confidence: 0.95
          });

          logger.info(`📝 发现引用帖子: ${href}`);
        }
      }
    } catch (error) {
      logger.error("提取引用帖子失败:", error);
    }

    return quotes;
  }

  async extractReplyRelationships(post) {
    const replies = [];

    try {
      const replyIndicators = await post.$$('.comments-comment-item, [data-control-name="reply"]');

      for (const replyEl of replyIndicators) {
        const parentLinkEl = await replyEl.$('a[href*="linkedin.com/posts"], a[href*="linkedin.com/feed/update"]');
        if (parentLinkEl) {
          const href = await parentLinkEl.getAttribute('href');

          replies.push({
            type: 'replied_to',
            url: href,
            text: '',
            context: 'reply_relationship',
            extraction_method: 'css_selector',
            confidence: 0.9
          });

          logger.info(`💬 发现回复关系: ${href}`);
        }
      }
    } catch (error) {
      logger.error("提取回复关系失败:", error);
    }

    return replies;
  }

  async getContextAroundElement(element) {
    try {
      const context = await element.evaluate((el) => {
        const parent = el.closest('.update-components-text, .feed-shared-text') || el.parentElement;
        return parent ? parent.textContent.trim().substring(0, 200) : '';
      });
      return context;
    } catch (error) {
      return '';
    }
  }

  isLinkedInPostUrl(url) {
    const postPatterns = [
      /linkedin\.com\/posts\//,
      /linkedin\.com\/feed\/update\/urn:li:activity/,
      /linkedin\.com\/pulse\//
    ];
    return postPatterns.some(pattern => pattern.test(url));
  }

  extractUsernameFromUrl(url) {
    const match = url.match(/\/in\/([^\/\?]+)/);
    return match ? match[1] : null;
  }

  // ===== 数据处理功能 =====

  async processRelationship(sourcePostId, sourceArtifactId, relationship) {
    try {
      if (relationship.type === 'linked' && relationship.url) {
        // 如果是LinkedIn帖子链接，尝试抓取目标帖子
        const targetPostId = await this.scrapeLinkedPostIfNeeded(relationship.url);
        
        if (targetPostId) {
          await this.saveRelationship(sourcePostId, targetPostId, sourceArtifactId, null, relationship);
        }
      } else {
        // 其他类型的关系直接保存
        await this.saveRelationship(sourcePostId, null, sourceArtifactId, null, relationship);
      }
    } catch (error) {
      logger.error("处理关联关系失败:", error);
    }
  }

  async scrapeLinkedPostIfNeeded(url) {
    if (this.processedUrls.has(url)) {
      logger.info(`📋 URL已处理过，跳过: ${url}`);
      return null;
    }

    this.processedUrls.add(url);

    try {
      logger.info(`🔍 抓取关联帖子: ${url}`);

      // 在新标签页中打开链接
      const newPage = await this.context.newPage();
      await newPage.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await newPage.waitForTimeout(3000);

      const postElement = await newPage.$('[data-id^="urn:li:activity"]');
      if (postElement) {
        const postData = await this.extractPostData(postElement, 0);
        if (postData) {
          const savedPostId = await this.savePost(postData);
          await newPage.close();
          return savedPostId;
        }
      }

      await newPage.close();
      return null;

    } catch (error) {
      logger.error(`❌ 抓取关联帖子失败: ${url}`, error);
      return null;
    }
  }

  async savePost(postData) {
    const query = `
      INSERT INTO artifacts (
        source, 
        source_id, 
        author, 
        content, 
        posted_at, 
        raw_data, 
        status
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (source, source_id) 
      DO UPDATE SET 
        author = EXCLUDED.author,
        content = EXCLUDED.content, 
        raw_data = EXCLUDED.raw_data,
        updated_at = NOW()
      RETURNING id
    `;

    const values = [
      "linkedin",
      postData.id,
      postData.author,
      postData.content,
      postData.timestamp,
      JSON.stringify(postData),
      "pending"
    ];

    try {
      const result = await db.pool.query(query, values);
      logger.info(`💾 帖子已保存，ID: ${result.rows[0].id}, 作者: ${postData.author}`);
      return result.rows[0].id;
    } catch (err) {
      if (err.code === "23505") {
        logger.info(`📋 帖子已存在: ${postData.author}`);
        // 获取现有帖子的ID
        const existingQuery = `SELECT id FROM artifacts WHERE source = $1 AND source_id = $2`;
        const existingResult = await db.pool.query(existingQuery, ["linkedin", postData.id]);
        return existingResult.rows[0]?.id || null;
      } else {
        logger.error(`❌ 保存帖子失败: ${err}`);
        return null;
      }
    }
  }

  async saveRelationship(sourcePostId, targetPostId, sourceArtifactId, targetArtifactId, relationshipData) {
    const query = `
      INSERT INTO post_relationships (
        source_post_id,
        target_post_id,
        relationship_type,
        source_url,
        source_artifact_id,
        target_artifact_id,
        mentioned_user,
        link_text,
        context_snippet,
        extraction_method,
        confidence_score
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (source_artifact_id, target_artifact_id, relationship_type) 
      DO UPDATE SET 
        confidence_score = GREATEST(post_relationships.confidence_score, EXCLUDED.confidence_score),
        updated_at = NOW()
      RETURNING id
    `;

    const values = [
      sourcePostId,
      targetPostId,
      relationshipData.type,
      relationshipData.url,
      sourceArtifactId,
      targetArtifactId,
      relationshipData.mentioned_user,
      relationshipData.text,
      relationshipData.context,
      relationshipData.extraction_method,
      relationshipData.confidence
    ];

    try {
      const result = await db.pool.query(query, values);
      logger.info(`🔗 关联关系已保存，ID: ${result.rows[0].id}, 类型: ${relationshipData.type}`);
      return result.rows[0].id;
    } catch (err) {
      if (err.code === "23505") {
        logger.info(`📋 关联关系已存在: ${relationshipData.type}`);
      } else {
        logger.error(`❌ 保存关联关系失败: ${err}`);
      }
      return null;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info("🔒 增强版LinkedIn爬虫已关闭");
    }
  }
}

async function main() {
  const scraper = new EnhancedLinkedInScraperWithRelationships(linkedinConfig);

  try {
    await scraper.init();
    await scraper.login();

    const results = await scraper.scrapeLinkedInPosts();
    
    logger.info("🎉 抓取完成统计:");
    logger.info(`✅ 成功抓取帖子: ${results.successCount}个`);
    logger.info(`🔗 发现关联关系: ${results.relationshipCount}个`);

  } catch (error) {
    logger.error("❌ 增强版LinkedIn爬虫执行失败:", error);
  } finally {
    await scraper.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("增强版LinkedIn爬虫执行失败:", err);
    process.exit(1);
  });
}

module.exports = { EnhancedLinkedInScraperWithRelationships }; 