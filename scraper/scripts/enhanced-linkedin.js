const { chromium } = require('playwright');
const { linkedinConfig } = require('../src/config');
const logger = require('../src/logger');
const db = require('../src/db');

class EnhancedLinkedInScraper {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  async init() {
    try {
      logger.info('Starting enhanced LinkedIn scraper...');
      
      const headless = process.env.BROWSER_HEADLESS !== 'false';
      this.browser = await chromium.launch({
        headless: headless,
        slowMo: 100  // Slow down actions, more human-like
      });
      
      this.context = await this.browser.newContext({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 },
        // 添加额外的浏览器特征
        extraHTTPHeaders: {
          'Accept-Language': 'en-US,en;q=0.9',
        }
      });
      
      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);
      
      logger.info('Enhanced scraper initialized successfully');
    } catch (error) {
      logger.error('Scraper initialization failed:', error);
      throw error;
    }
  }

  async loginWithCookie() {
    try {
      logger.info('Logging in with cookie...');
      const cookies = JSON.parse(this.config.cookie);
      await this.context.addCookies(cookies);
      
      await this.page.goto('https://www.linkedin.com/feed/', { 
        waitUntil: 'domcontentloaded',
        timeout: 30000 
      });
      
      // 等待页面完全稳定
      await this.page.waitForTimeout(5000);
      logger.info('Cookie login successful');
    } catch (error) {
      logger.error('Cookie login failed:', error);
      throw error;
    }
  }

  async ensurePageFullyLoaded() {
    try {
      // 1. Wait for main content to load
      await this.page.waitForSelector('[data-id^="urn:li:activity"]', { timeout: 10000 });
      
      // 2. Scroll to load more content
      logger.info('Scrolling to load more content...');
      for (let i = 0; i < 3; i++) {
        await this.page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
        });
        await this.page.waitForTimeout(2000);
      }
      
      // 3. Scroll back to top
      await this.page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await this.page.waitForTimeout(2000);
      
    } catch (error) {
      logger.warn('Page loading may be incomplete:', error.message);
    }
  }

  async extractPostData(post, index) {
    try {
      const postData = {
        extracted_at: new Date().toISOString(),
        extraction_method: 'enhanced'
      };

      // Scroll to post in view
      await post.scrollIntoViewIfNeeded();
      await this.page.waitForTimeout(1000);

      // 1. Basic information
      const postId = await post.getAttribute('data-id');
      postData.id = postId;
      
      // 2. Extract author information
      postData.author = await this.extractWithFallbacks(post, [
        '.update-components-actor__title',
        '.update-components-actor__name', 
        '.feed-shared-actor__name',
        '[data-control-name="actor_name"]',
        'span[aria-hidden="true"]'
      ]);
      
      // 3. Avatar
      const avatarEl = await post.$('.update-components-actor__avatar img, .feed-shared-actor__avatar img');
      if (avatarEl) {
        postData.author_avatar = await avatarEl.getAttribute('src');
      }
      
      // 4. Author job/company
      postData.author_title = await this.extractWithFallbacks(post, [
        '.update-components-actor__description',
        '.feed-shared-actor__sub-description'
      ]);
      
      // 5. Extract content (may be dynamically loaded)
      postData.content = await this.extractContentWithJS(post);
      
      // 6. Time information - use multiple methods
      postData.timestamp = await this.extractTimestamp(post);
      
      // 7. Interaction data - wait for loading
      const engagement = await this.extractEngagementData(post);
      Object.assign(postData, engagement);
      
      // 8. Media content
      const media = await this.extractMediaContent(post);
      Object.assign(postData, media);
      
      // 9. Link information
      const linkInfo = await this.extractLinkInfo(post);
      Object.assign(postData, linkInfo);
      
      // 10. Hashtags
      postData.hashtags = await this.extractHashtags(post);
      
      // 11. Post type inference
      postData.post_type = this.inferPostType(postData);
      
      logger.info(`Successfully extracted post ${index}: ${postData.author || 'Unknown'}`);
      return postData;
      
    } catch (error) {
      logger.error(`Failed to extract post ${index} data:`, error);
      return {
        id: await post.getAttribute('data-id'),
        error: error.message,
        extracted_at: new Date().toISOString()
      };
    }
  }

  async extractWithFallbacks(post, selectors) {
    for (const selector of selectors) {
      try {
        const element = await post.$(selector);
        if (element) {
          const text = await element.textContent();
          if (text && text.trim()) {
            return text.trim();
          }
        }
      } catch (e) {
      // Continue to next selector
      }
    }
    return null;
  }

  async extractContentWithJS(post) {
    try {
      // Use JavaScript to extract content (may be dynamically loaded)
      const content = await post.evaluate((element) => {
        const contentSelectors = [
          '.update-components-text',
          '.feed-shared-text',
          '.update-components-article',
          '.feed-shared-update-v2__description-wrapper'
        ];
        
        for (const selector of contentSelectors) {
          const el = element.querySelector(selector);
          if (el && el.textContent.trim()) {
            return el.textContent.trim();
          }
        }
        return null;
      });
      
      return content;
    } catch (error) {
      return null;
    }
  }

  async extractTimestamp(post) {
    try {
      // Multiple time extraction strategies
      const strategies = [
        // Strategy 1: Directly get datetime attribute
        async () => {
          const timeEl = await post.$('time[datetime]');
          if (timeEl) {
            return await timeEl.getAttribute('datetime');
          }
          return null;
        },
        
        // Strategy 2: Extract from text
        async () => {
          const timeEl = await post.$('time, .update-components-actor__sub-description');
          if (timeEl) {
            const text = await timeEl.textContent();
            return text?.trim();
          }
          return null;
        },
        
        // Strategy 3: JavaScript execution
        async () => {
          return await post.evaluate((element) => {
            const timeElement = element.querySelector('time[datetime]');
            if (timeElement) {
              return timeElement.getAttribute('datetime') || timeElement.textContent.trim();
            }
            return null;
          });
        }
      ];
      
      for (const strategy of strategies) {
        const result = await strategy();
        if (result) return result;
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }

  async extractEngagementData(post) {
    try {
      const engagement = {};
      
      // Wait for interaction elements to load
      await this.page.waitForTimeout(1000);
      
      // Likes
      const likesEl = await post.$('[data-control-name="reactions_count"], .social-counts-reactions__count, [aria-label*="reaction"]');
      if (likesEl) {
        const text = await likesEl.textContent();
        engagement.likes = text?.trim();
      }
      
      // Comments
      const commentsEl = await post.$('[data-control-name="comments_count"], .social-counts-comments__count, [aria-label*="comment"]');
      if (commentsEl) {
        const text = await commentsEl.textContent();
        engagement.comments = text?.trim();
      }
      
      // Shares
      const sharesEl = await post.$('[data-control-name="share_count"], .social-counts-shares__count');
      if (sharesEl) {
        const text = await sharesEl.textContent();
        engagement.shares = text?.trim();
      }
      
      return engagement;
    } catch (error) {
      return {};
    }
  }

  async extractMediaContent(post) {
    try {
      const media = {};
      
      // Images
      const images = await post.$$('.update-components-image img, .feed-shared-image img, img[alt*="post image"]');
      if (images.length > 0) {
        const imageSrcs = [];
        for (const img of images) {
          const src = await img.getAttribute('src');
          if (src && !src.includes('data:')) {
            imageSrcs.push(src);
          }
        }
        if (imageSrcs.length > 0) {
          media.images = imageSrcs;
          media.image_count = imageSrcs.length;
        }
      }
      
      // Videos
      const videos = await post.$$('video, .video-thumbnail, [data-test-id*="video"]');
      if (videos.length > 0) {
        media.has_video = true;
        media.video_count = videos.length;
      }
      
      return media;
    } catch (error) {
      return {};
    }
  }

  async extractLinkInfo(post) {
    try {
      const linkInfo = {};
      
      const linkEl = await post.$('.update-components-article__link, .feed-shared-article__link, a[href*="linkedin.com/posts"]');
      if (linkEl) {
        linkInfo.link = await linkEl.getAttribute('href');
      }
      
      const titleEl = await post.$('.update-components-article__title, .feed-shared-article__title');
      if (titleEl) {
        linkInfo.link_title = await titleEl.textContent();
      }
      
      return linkInfo;
    } catch (error) {
      return {};
    }
  }

  async extractHashtags(post) {
    try {
      const hashtags = await post.$$('a[href*="/hashtag/"]');
      const hashtagTexts = [];
      
      for (const tag of hashtags) {
        const text = await tag.textContent();
        if (text) {
          hashtagTexts.push(text.trim());
        }
      }
      
      return hashtagTexts.length > 0 ? hashtagTexts : null;
    } catch (error) {
      return null;
    }
  }

  inferPostType(postData) {
    if (postData.images && postData.images.length > 0) return 'image';
    if (postData.has_video) return 'video';
    if (postData.link) return 'link';
    return 'text';
  }

  async scrapeEnhancedPosts(count = 20) {
    try {
      logger.info(`Starting enhanced LinkedIn scraper with ${count} posts...`);
      
      await this.ensurePageFullyLoaded();
      
      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      logger.info(`Found ${posts.length} post containers`);
      
      const scrapedPosts = [];
      const maxPosts = Math.min(posts.length, count);
      
      for (let i = 0; i < maxPosts; i++) {
        logger.info(`Processing post ${i + 1}/${maxPosts}...`);
        
        const postData = await this.extractPostData(posts[i], i + 1);
        scrapedPosts.push(postData);
        
        // After processing a few posts, take a break
        if ((i + 1) % 5 === 0) {
          await this.page.waitForTimeout(2000);
        }
      }
      
      logger.info(`Enhanced scraping completed, total ${scrapedPosts.length} posts`);
      return scrapedPosts;
      
    } catch (error) {
      logger.error('Enhanced scraping failed:', error);
      throw error;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Enhanced scraper closed');
    }
  }
}

// Enhanced version saved to database
async function saveEnhancedPost(post) {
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
      author = $3, 
      content = $4, 
      posted_at = $5, 
      raw_data = $6,
      updated_at = NOW()
    RETURNING id
  `;

  // Process timestamp - if invalid, use current time
  let timestamp = new Date().toISOString();
  if (post.timestamp) {
    try {
      // Try to parse timestamp
      if (post.timestamp.includes('T') && post.timestamp.includes('Z')) {
        // Looks like ISO format
        timestamp = post.timestamp;
      } else {
        // Other format, use current time
        timestamp = new Date().toISOString();
      }
    } catch (e) {
      // Parse failed, use current time
      timestamp = new Date().toISOString();
    }
  }

  const values = [
    'linkedin',
    post.id,
    post.author || 'Unknown author',
    post.content || '',
    timestamp,
    JSON.stringify(post),
    'pending'
  ];

  try {
    const result = await db.pool.query(query, values);
      logger.info(`Enhanced data saved successfully, ID: ${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (err) {
    logger.error(`Enhanced data save failed: ${err}`);
    throw err;
  }
}

async function main() {
  const scraper = new EnhancedLinkedInScraper(linkedinConfig);
  
  try {
    await db.testConnection();
    await scraper.init();
    await scraper.loginWithCookie();
    
    const posts = await scraper.scrapeEnhancedPosts(10);
    
    logger.info('Saving enhanced data to database...');
    for (const post of posts) {
      await saveEnhancedPost(post);
    }
    
    logger.info('LinkedIn enhanced scraping task completed');
  } catch (error) {
    logger.error('LinkedIn enhanced scraping task failed:', error);
  } finally {
    await scraper.close();
  }
}

if (require.main === module) {
  main().catch(err => {
    logger.error('Script execution failed:', err);
    process.exit(1);
  });
}

module.exports = { EnhancedLinkedInScraper, saveEnhancedPost }; 