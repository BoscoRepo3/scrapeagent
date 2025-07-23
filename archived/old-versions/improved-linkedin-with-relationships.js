const { chromium } = require("playwright");
const { linkedinConfig } = require("../src/config");
const logger = require("../src/logger");
const db = require("../src/db");

class ImprovedLinkedInScraperWithRelationships {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.processedUrls = new Set(); // 已处理的URL
    this.scrapedPosts = new Map(); // 存储已抓取的帖子ID映射
  }

  async init() {
    try {
      logger.info("🚀 improved linkedin scraper with relationships init...");      

      const headless = process.env.BROWSER_HEADLESS !== "false";
      this.browser = await chromium.launch({
        headless: headless,
        slowMo: 200, // slower actions, more human-like behavior        
      });

      this.context = await this.browser.newContext({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 800 },
        extraHTTPHeaders: {
          "Accept-Language": "en-US,en;q=0.9",
        },
      });

      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);

      logger.info("✅ improved linkedin scraper with relationships init success");
    } catch (error) {
      logger.error("❌ improved linkedin scraper with relationships init failed:", error);
      throw error;
    }
  }

  async loginWithCookieOrCredentials() {
    try {
      // try to login with cookie first
      if (this.config.cookie) {
        logger.info("🍪 try to login with cookie...");
        const cookies = JSON.parse(this.config.cookie);
        await this.context.addCookies(cookies);

        await this.page.goto("https://www.linkedin.com/feed/", {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });

        await this.page.waitForTimeout(3000);
        
        // check if login success
        const isLoggedIn = await this.page.evaluate(() => {
          return !document.querySelector('.nav__button-secondary');
        });

        if (isLoggedIn) {
          logger.info("✅ login with cookie success");
          return;
        }
      }

      // backup: login with username and password
      logger.info("🔑 try to login with username and password...");
      await this.page.goto("https://www.linkedin.com/login", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.page.waitForTimeout(2000);
      await this.page.waitForSelector('input#username', { timeout: 10000 });

      await this.page.fill('input#username', this.config.username);
      await this.page.fill('input#password', this.config.password);
      await this.page.click('button[type="submit"]');

      await this.page.waitForTimeout(5000);
      logger.info("✅ login with username and password success");

    } catch (error) {
      logger.error("❌ login failed:", error);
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

    return cleaned || null;
  }

  /**
   * extract post content with media detection
   */
  async extractContent(post) {
    let textContent = "";
    
    // 首先提取文本内容
    const contentSelectors = [
      ".update-components-text",
      ".feed-shared-text",
      ".feed-shared-update-v2__description",
      ".feed-shared-article__description",
      ".break-words",
      "[data-test-id='main-feed-activity-card'] .break-words",
      // 额外的内容选择器
      ".feed-shared-text__text-view",
      ".update-components-text .break-words",
      ".feed-shared-update-v2 .break-words"
    ];

    for (const selector of contentSelectors) {
      try {
        const element = await post.$(selector);
        if (element) {
          const content = await element.textContent();
          if (content && content.trim() && content.trim() !== '...') {
            textContent = content.trim();
            break;
          }
        }
      } catch (e) {
        // continue to next selector
      }
    }

    // 检测媒体内容
    const mediaInfo = await this.extractMediaContent(post);
    
    // 组合文本内容和媒体信息
    let finalContent = textContent;
    
    if (mediaInfo.hasImages) {
      if (mediaInfo.imageUrls && mediaInfo.imageUrls.length > 0) {
        finalContent += `\n\n[📷 Images: ${mediaInfo.imageUrls.join(', ')}]`;
      } else {
        finalContent += `\n\n[📷 Contains images - view original post for details]`;
      }
    }
    
    if (mediaInfo.hasVideo) {
      finalContent += `\n\n[🎥 Contains video - please view original post]`;
    }
    
    if (mediaInfo.hasArticle) {
      finalContent += `\n\n[📄 Shared article: ${mediaInfo.articleTitle || 'view original post'}]`;
    }

    // 如果没有任何内容，返回媒体信息
    if (!finalContent.trim()) {
      if (mediaInfo.hasImages || mediaInfo.hasVideo || mediaInfo.hasArticle) {
        return "[Media Post - No Text Content]";
      }
      return "";
    }

    return finalContent;
  }

  /**
   * extract media content from post
   */
  async extractMediaContent(post) {
    const mediaInfo = {
      hasImages: false,
      hasVideo: false,
      hasArticle: false,
      imageUrls: [],
      articleTitle: null
    };

    try {
      // 检测图片
      const imageElements = await post.$$('img[src*="media"], .feed-shared-image img, .update-components-image img');
      if (imageElements.length > 0) {
        mediaInfo.hasImages = true;
        
        // 尝试提取图片URL
        for (const imgEl of imageElements.slice(0, 3)) { // 最多提取3张图片
          try {
            const src = await imgEl.getAttribute('src');
            if (src && src.includes('media') && !src.includes('profile-displayphoto')) {
              // 过滤掉头像，只保留帖子图片
              mediaInfo.imageUrls.push(src);
            }
          } catch (e) {
            // continue
          }
        }
        
        logger.info(`📷 发现 ${imageElements.length} 张图片`);
      }

      // 检测视频
      const videoElements = await post.$$('video, .feed-shared-video, .update-components-video, [data-test-id*="video"]');
      if (videoElements.length > 0) {
        mediaInfo.hasVideo = true;
        logger.info(`🎥 发现视频内容`);
      }

      // 检测分享的文章
      const articleElement = await post.$('.feed-shared-article, .update-components-article');
      if (articleElement) {
        mediaInfo.hasArticle = true;
        
        // 尝试提取文章标题
        const titleElement = await articleElement.$('.feed-shared-article__title, .update-components-article__title');
        if (titleElement) {
          const title = await titleElement.textContent();
          if (title && title.trim()) {
            mediaInfo.articleTitle = title.trim();
          }
        }
        
        logger.info(`📄 发现分享文章: ${mediaInfo.articleTitle || '无标题'}`);
      }

    } catch (error) {
      logger.warn("媒体内容检测失败:", error);
    }

    return mediaInfo;
  }

  /**
   * extract post timestamp
   */
  async extractTimestamp(post) {
    // 先尝试直接的时间选择器，限制在当前帖子范围内
    const timeSelectors = [
      'time[datetime]', // 优先选择有datetime属性的time元素
      '.update-components-actor__sub-description time',
      '.feed-shared-actor__sub-description time',
      '.update-components-actor__meta time'
    ];

    for (const selector of timeSelectors) {
      try {
        const timeEl = await post.$(selector);
        if (timeEl) {
          const datetime = await timeEl.getAttribute('datetime');
          if (datetime) {
            logger.info(`✅ 找到datetime属性: ${datetime}`);
            return new Date(datetime).toISOString();
          }
        }
      } catch (error) {
        continue;
      }
    }

    // 如果没有datetime属性，尝试更精确的文本时间提取
    try {
      const timeResult = await post.evaluate(() => {
        // 在当前帖子范围内查找时间模式
        const timePatterns = [
          { regex: /\b(\d+)\s*m(?:in)?(?:ute)?s?\s*ago\b/i, unit: 'minutes' },
          { regex: /\b(\d+)\s*h(?:our)?s?\s*ago\b/i, unit: 'hours' },
          { regex: /\b(\d+)\s*d(?:ay)?s?\s*ago\b/i, unit: 'days' },
          { regex: /\b(\d+)\s*w(?:eek)?s?\s*ago\b/i, unit: 'weeks' },
          { regex: /\b(\d+)\s*mo(?:nth)?s?\s*ago\b/i, unit: 'months' }
        ];
        
        // 获取当前帖子内的所有文本内容
        const postText = this.textContent || '';
        
        // 查找最具体的时间模式（优先级：分钟 > 小时 > 天 > 周 > 月）
        for (const pattern of timePatterns) {
          const match = postText.match(pattern.regex);
          if (match) {
            return {
              text: match[0],
              value: parseInt(match[1]),
              unit: pattern.unit
            };
          }
        }
        
        return null;
      });

      if (timeResult) {
        const now = new Date();
        const result = new Date(now);
        
        switch (timeResult.unit) {
          case 'minutes':
            result.setMinutes(result.getMinutes() - timeResult.value);
            break;
          case 'hours':
            result.setHours(result.getHours() - timeResult.value);
            break;
          case 'days':
            result.setDate(result.getDate() - timeResult.value);
            break;
          case 'weeks':
            result.setDate(result.getDate() - (timeResult.value * 7));
            break;
          case 'months':
            result.setMonth(result.getMonth() - timeResult.value);
            break;
        }
        
        logger.info(`✅ 时间解析成功: "${timeResult.text}" -> ${result.toISOString()}`);
        return result.toISOString();
      }
    } catch (error) {
      logger.warn("时间文本提取失败:", error);
    }
    
    // 最后的回退方案：检查time元素的文本内容
    try {
      const timeElements = await post.$$('time');
      for (const timeEl of timeElements) {
        const timeText = await timeEl.textContent();
        if (timeText) {
          logger.info(`⏰ 解析时间: "${timeText}" 在 ${new Date().toISOString()}`);
          const parsedTime = this.parseRelativeTime(timeText.trim());
          if (parsedTime) {
            return parsedTime.toISOString();
          }
        }
      }
    } catch (error) {
      // ignore
    }
    
    logger.warn("⚠️ 无法提取时间戳，使用当前时间");
    const now = new Date();
    now.setMinutes(now.getMinutes() - Math.floor(Math.random() * 60)); // 随机1小时内
    return now.toISOString();
  }

  /**
   * parse relative time like "2h ago", "1d ago", "7h", etc.
   */
  parseRelativeTime(timeText) {
    if (!timeText) return null;

    const now = new Date();
    const text = timeText.toLowerCase().trim();
    
    // 添加调试信息
    logger.info(`⏰ 解析时间: "${timeText}" 在 ${now.toISOString()}`);

    // 匹配各种时间格式，包括简短格式（如"7h"）和完整格式（如"7 hours ago"）
    const patterns = [
      // 简短格式
      { regex: /^(\d+)\s*m$/i, unit: 'minutes' },
      { regex: /^(\d+)\s*h$/i, unit: 'hours' },
      { regex: /^(\d+)\s*d$/i, unit: 'days' },
      { regex: /^(\d+)\s*w$/i, unit: 'weeks' },
      { regex: /^(\d+)\s*mo$/i, unit: 'months' },
      // 带ago的格式
      { regex: /(\d+)\s*m(?:in)?(?:ute)?s?\s*ago/i, unit: 'minutes' },
      { regex: /(\d+)\s*h(?:our)?s?\s*ago/i, unit: 'hours' },
      { regex: /(\d+)\s*d(?:ay)?s?\s*ago/i, unit: 'days' },
      { regex: /(\d+)\s*w(?:eek)?s?\s*ago/i, unit: 'weeks' },
      { regex: /(\d+)\s*mo(?:nth)?s?\s*ago/i, unit: 'months' },
      { regex: /(\d+)\s*y(?:ear)?s?\s*ago/i, unit: 'years' }
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern.regex);
      if (match) {
        const value = parseInt(match[1]);
        const result = new Date(now);
        
        switch (pattern.unit) {
          case 'minutes':
            result.setMinutes(result.getMinutes() - value);
            break;
          case 'hours':
            result.setHours(result.getHours() - value);
            break;
          case 'days':
            result.setDate(result.getDate() - value);
            break;
          case 'weeks':
            result.setDate(result.getDate() - (value * 7));
            break;
          case 'months':
            result.setMonth(result.getMonth() - value);
            break;
          case 'years':
            result.setFullYear(result.getFullYear() - value);
            break;
        }
        
        logger.info(`✅ 时间解析成功: "${timeText}" -> ${result.toISOString()}`);
        return result;
      }
    }

    logger.warn(`❌ 无法解析时间格式: "${timeText}"`);
    return null;
  }

  /**
   * ensure page is fully loaded
   */
  async ensurePageLoaded() {
    logger.info("📜 scroll to load more content...");
    
    // scroll down multiple times to load content
    for (let i = 0; i < 3; i++) {
      await this.page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await this.page.waitForTimeout(2000);
    }

    // wait for network to be idle
    try {
      await this.page.waitForLoadState('networkidle', { timeout: 10000 });
    } catch (e) {
      logger.warn("network idle timeout, continuing...");
    }

    await this.page.waitForTimeout(2000);
    logger.info("✅ page content loaded");
  }

  // ===== 关联关系提取功能 =====

  async extractRelationships(post, postData) {
    const relationships = [];

    try {
      // 1. 提取LinkedIn帖子链接
      const postLinks = await this.extractLinkedInPostLinks(post);
      relationships.push(...postLinks);

      // 2. 提取用户提到 (@mentions)
      const mentions = await this.extractUserMentions(post, postData.author);
      relationships.push(...mentions);

      // 3. 提取引用的帖子
      const quotes = await this.extractQuotedPosts(post);
      relationships.push(...quotes);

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

  async extractUserMentions(post, postAuthor) {
    const mentions = [];

    try {
      const mentionElements = await post.$$('a[href*="/in/"], a[href*="/company/"]');

      for (const mentionEl of mentionElements) {
        const href = await mentionEl.getAttribute('href');
        const text = await mentionEl.textContent();

        if (href && (text?.startsWith('@') || href.includes('/in/'))) {
          const context = await this.getContextAroundElement(mentionEl);
          const username = this.extractUsernameFromUrl(href);

          // 过滤掉作者自己的提及
          if (username && !this.isSelfMention(username, postAuthor, text)) {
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
          } else if (username) {
            logger.debug(`⏭️ 跳过自我提及: ${username} (作者: ${postAuthor})`);
          }
        }
      }
    } catch (error) {
      logger.error("提取用户提到失败:", error);
    }

    return mentions;
  }

  /**
   * 检查是否是自我提及
   */
  isSelfMention(username, postAuthor, linkText) {
    if (!username || !postAuthor) return false;

    // 规范化作者名称用于比较
    const normalizedAuthor = postAuthor.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedUsername = username.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedLinkText = linkText?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';

    // 检查用户名是否包含作者名称的主要部分
    const authorParts = normalizedAuthor.split(/\s+/).filter(part => part.length > 2);
    
    for (const part of authorParts) {
      if (normalizedUsername.includes(part) || normalizedLinkText.includes(part)) {
        return true;
      }
    }

    // 检查是否是常见的自我提及模式
    if (normalizedLinkText.includes(normalizedAuthor) || 
        normalizedAuthor.includes(normalizedLinkText.replace(/\s+/g, ''))) {
      return true;
    }

    return false;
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

  // ===== 主要抓取功能 =====

  async scrapeImprovedPostsWithRelationships(count = 20) {
    try {
      logger.info(`🎯 start improved linkedin scraper with relationships, target: ${count} posts`);

      await this.page.goto("https://www.linkedin.com/feed/", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.ensurePageLoaded();

      // get all post elements
      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      logger.info(`📊 find ${posts.length} posts`);

      const extractedPosts = [];
      let relationshipCount = 0;
      const targetCount = Math.min(count, posts.length);

      for (let i = 0; i < targetCount; i++) {
        logger.info(`🔍 process ${i + 1}/${targetCount} post...`);
        
        const post = posts[i];
        
        try {
          // extract basic post data
          const postId = await post.getAttribute("data-id");
          const author = await this.extractAuthorInfo(post);
          const content = await this.extractContent(post);

          // 提取真实的发布时间
          const timestamp = await this.extractTimestamp(post);

          const postData = {
            id: postId,
            author: author,
            content: content,
            timestamp: timestamp,
            url: `https://www.linkedin.com/feed/update/${postId}/`,
            extraction_method: "improved_with_relationships"
          };

          logger.info(`✅ success extract: ${author} - ${content.substring(0, 50)}...`);
          extractedPosts.push(postData);

          // extract relationships
          const relationships = await this.extractRelationships(post, postData);
          if (relationships.length > 0) {
            postData.relationships = relationships;
            relationshipCount += relationships.length;
          }

          await this.page.waitForTimeout(500); // avoid being too fast

        } catch (error) {
          logger.error(`❌ process post ${i + 1} failed:`, error);
        }
      }

      logger.info(`🎉 improved linkedin scraper with relationships completed, total ${extractedPosts.length} posts, ${relationshipCount} relationships`);
      return { posts: extractedPosts, relationshipCount };

    } catch (error) {
      logger.error("❌ scrape improved posts with relationships failed:", error);
      throw error;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info("🔒 improved linkedin scraper with relationships closed");
    }
  }
}

// ===== 数据保存功能 =====

async function saveImprovedPostWithRelationships(postData) {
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
    const savedPostId = result.rows[0].id;
    logger.info(`💾 improved linkedin scraper with relationships data saved, id: ${savedPostId}`);

    // save relationships if any
    if (postData.relationships && postData.relationships.length > 0) {
      for (const relationship of postData.relationships) {
        await saveRelationship(savedPostId, postData.id, relationship);
      }
    }

    return savedPostId;
  } catch (err) {
    if (err.code === "23505") {
      logger.info(`📋 post already exists: ${postData.author}`);
      // get existing post id
      const existingQuery = `SELECT id FROM artifacts WHERE source = $1 AND source_id = $2`;
      const existingResult = await db.pool.query(existingQuery, ["linkedin", postData.id]);
      return existingResult.rows[0]?.id || null;
    } else {
      logger.error(`❌ save improved linkedin scraper with relationships data failed: ${err}`);
      return null;
    }
  }
}

async function saveRelationship(sourcePostId, sourceArtifactId, relationshipData) {
  const query = `
    INSERT INTO post_relationships (
      source_post_id,
      relationship_type,
      source_url,
      source_artifact_id,
      mentioned_user,
      link_text,
      context_snippet,
      extraction_method,
      confidence_score
    ) 
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (source_artifact_id, target_artifact_id, relationship_type) 
    DO UPDATE SET 
      confidence_score = GREATEST(post_relationships.confidence_score, EXCLUDED.confidence_score),
      updated_at = NOW()
    RETURNING id
  `;

  const values = [
    sourcePostId,
    relationshipData.type,
    relationshipData.url,
    sourceArtifactId,
    relationshipData.mentioned_user,
    relationshipData.text,
    relationshipData.context,
    relationshipData.extraction_method,
    relationshipData.confidence
  ];

  try {
    const result = await db.pool.query(query, values);
    logger.info(`🔗 relationship saved, id: ${result.rows[0].id}, type: ${relationshipData.type}`);
    return result.rows[0].id;
  } catch (err) {
    if (err.code === "23505") {
      logger.info(`📋 relationship already exists: ${relationshipData.type}`);
    } else {
      logger.error(`❌ save relationship failed: ${err}`);
    }
    return null;
  }
}

async function main() {
  // test database connection
  try {
    await db.pool.query('SELECT 1');
    logger.info("Database connection successful");
  } catch (error) {
    logger.error("Database connection failed:", error);
    process.exit(1);
  }

  const scraper = new ImprovedLinkedInScraperWithRelationships(linkedinConfig);

  try {
    await scraper.init();
    await scraper.loginWithCookieOrCredentials();

    const results = await scraper.scrapeImprovedPostsWithRelationships(20);
    
    logger.info("save improved linkedin scraper with relationships data to database...");
    
    for (const post of results.posts) {
      await saveImprovedPostWithRelationships(post);
    }

    logger.info("✅ improved linkedin scraper with relationships task completed!");
    logger.info(`📊 成功抓取: ${results.posts.length} 个帖子`);
    logger.info(`🔗 发现关联: ${results.relationshipCount} 个关系`);

  } catch (error) {
    logger.error("❌ improved linkedin scraper with relationships failed:", error);
  } finally {
    await scraper.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("improved linkedin scraper with relationships execution failed:", err);
    process.exit(1);
  });
}

module.exports = { ImprovedLinkedInScraperWithRelationships }; 