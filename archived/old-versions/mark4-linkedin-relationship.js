const { chromium } = require("playwright");
const { linkedinConfig } = require("../src/config");
const logger = require("../src/logger");
const db = require("../src/db");

class LinkedInRelationshipScraper {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.maxDepth = 2; // max depth to avoid infinite recursion
    this.processedUrls = new Set(); // processed urls to avoid duplicates
  }

  async init() {
    try {
      logger.info("🔗 启动LinkedIn关联关系爬虫...");

      const headless = process.env.BROWSER_HEADLESS !== "false";
      this.browser = await chromium.launch({
        headless: headless,
        slowMo: 300, // slower actions to avoid detection
      });

      this.context = await this.browser.newContext({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 800 },
      });

      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);

      logger.info("✅ linkedin relationship scraper init success");
    } catch (error) {
      logger.error("❌ linkedin relationship scraper init failed:", error);
      throw error;
    }
  }

  async login() {
    try {
      // try to login with cookie first
      if (this.config.cookie) {
        logger.info("🍪 try to login with cookie...");
        const cookies = JSON.parse(this.config.cookie);
        await this.context.addCookies(cookies);
      }

      await this.page.goto("https://www.linkedin.com/feed/", {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.page.waitForTimeout(3000);
      logger.info("✅ login success");
    } catch (error) {
      logger.error("❌ login failed:", error);
      throw error;
    }
  }

  /**
   * extract all links and mentions from post
   */
  async extractRelationships(post, postData) {
    const relationships = [];

    try {
      // 1. extract linkedin post links
      const postLinks = await this.extractLinkedInPostLinks(post);
      relationships.push(...postLinks);

      // 2. extract user mentions (@mentions)
      const mentions = await this.extractUserMentions(post);
      relationships.push(...mentions);

      // 3. extract quoted posts
      const quotes = await this.extractQuotedPosts(post);
      relationships.push(...quotes);

      // 4. extract reply relationships
      const replies = await this.extractReplyRelationships(post);
      relationships.push(...replies);

      logger.info(`🔍 find ${relationships.length} relationships in post`);
      return relationships;

    } catch (error) {
      logger.error("❌ extract relationships failed:", error);
      return [];
    }
  }

  /**
   * extract linkedin post links
   */
  async extractLinkedInPostLinks(post) {
    const links = [];

    try {
      // find all links
      const linkElements = await post.$$('a[href*="linkedin.com"]');

      for (const linkEl of linkElements) {
        const href = await linkEl.getAttribute('href');
        const text = await linkEl.textContent();

        if (href && this.isLinkedInPostUrl(href)) {
          // get context around link
          const context = await this.getContextAroundElement(linkEl);

          links.push({
            type: 'linked',
            url: href,
            text: text?.trim() || '',
            context: context,
            extraction_method: 'css_selector',
            confidence: 0.9
          });

          logger.info(`🔗 find linkedin post link: ${href}`);
        }
      }
    } catch (error) {
      logger.error("❌ extract linkedin post link failed:", error);
    }

    return links;
  }

  /**
   * extract user mentions (@mentions)
   */
  async extractUserMentions(post) {
    const mentions = [];

    try {
      // find @mentioned users
      const mentionElements = await post.$$('a[href*="/in/"], a[href*="/company/"]');

      for (const mentionEl of mentionElements) {
        const href = await mentionEl.getAttribute('href');
        const text = await mentionEl.textContent();

        if (href && text && text.startsWith('@') || href.includes('/in/')) {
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

          logger.info(`👤 find user mentioned: ${username}`);
        }
      }
    } catch (error) {
      logger.error("❌ extract user mentions failed:", error);
    }

    return mentions;
  }

  /**
   * extract quoted posts (forward, share, etc.)
   */
  async extractQuotedPosts(post) {
    const quotes = [];

    try {
      // find quoted content
      const quoteElements = await post.$$('.feed-shared-article, .feed-shared-update-v2');

      for (const quoteEl of quoteElements) {
        const linkEl = await quoteEl.$('a[href*="linkedin.com/posts"]');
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

          logger.info(`📝 find quoted post: ${href}`);
        }
      }
    } catch (error) {
      logger.error("❌ extract quoted posts failed:", error);
    }

    return quotes;
  }

  /**
    * extract reply relationships
   */
  async extractReplyRelationships(post) {
    const replies = [];

    try {
      // find reply indicators
      const replyIndicators = await post.$$('[data-control-name="reply"], .comments-comment-item');

      for (const replyEl of replyIndicators) {
        const parentLinkEl = await replyEl.$('a[href*="linkedin.com/posts"]');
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

          logger.info(`💬 find reply relationship: ${href}`);
        }
      }
    } catch (error) {
      logger.error("❌ extract reply relationships failed:", error);
    }

    return replies;
  }

  /**
   * get context text around element
   */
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

  /**
   * check if url is linkedin post url
   */
  isLinkedInPostUrl(url) {
    const postPatterns = [
      /linkedin\.com\/posts\//,
      /linkedin\.com\/feed\/update\/urn:li:activity/,
      /linkedin\.com\/pulse\//
    ];
    return postPatterns.some(pattern => pattern.test(url));
  }

  /**
   * extract username from url
   */
  extractUsernameFromUrl(url) {
    const match = url.match(/\/in\/([^\/\?]+)/);
    return match ? match[1] : null;
  }

  /**
   * scrape linkedin post recursively
   */
  async scrapeLinkedPost(url, depth = 0) {
    if (depth >= this.maxDepth) {
      logger.warn(`⚠️ reach max depth ${this.maxDepth}, stop recursion: ${url}`);
      return null;
    }

    if (this.processedUrls.has(url)) {
      logger.info(`📋 url already processed, skip: ${url}`);
      return null;
    }

    this.processedUrls.add(url);

    try {
      logger.info(`🔍 scrape linkedin post recursively (depth ${depth}): ${url}`);

      await this.page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      await this.page.waitForTimeout(3000);

          // find main post content
      const postElement = await this.page.$('[data-id^="urn:li:activity"]');
      if (!postElement) {
        logger.warn(`⚠️ main post content not found: ${url}`);
        return null;
      }

      // extract post data
      const postData = await this.extractSinglePostData(postElement, url);
      if (postData) {
        // save post data
        const savedPostId = await this.saveLinkedPost(postData, depth);

        // recursively find more relationships
        if (depth < this.maxDepth - 1) {
          const relationships = await this.extractRelationships(postElement, postData);
          for (const rel of relationships) {
            if (rel.url && this.isLinkedInPostUrl(rel.url)) {
              await this.scrapeLinkedPost(rel.url, depth + 1);
            }
          }
        }

        return savedPostId;
      }

    } catch (error) {
      logger.error(`❌ scrape linkedin post failed: ${url}`, error);
      return null;
    }
  }

  /**
   * extract single post data
   */
  async extractSinglePostData(postElement, url) {
    try {
      const postId = await postElement.getAttribute("data-id") || this.generateIdFromUrl(url);
      
      // extract author
      const authorEl = await postElement.$('.update-components-actor__title span[aria-hidden="true"]');
      const author = authorEl ? await authorEl.textContent() : 'Unknown Author';

      // extract content
      const contentEl = await postElement.$('.update-components-text');
      const content = contentEl ? await contentEl.textContent() : '';

      return {
        id: postId,
        author: author?.trim(),
        content: content?.trim(),
        timestamp: new Date().toISOString(),
        url: url,
        extraction_method: 'relationship_scraper'
      };

    } catch (error) {
      logger.error("❌ extract post data failed:", error);
      return null;
    }
  }

  /**
   * generate id from url
   */
  generateIdFromUrl(url) {
    const match = url.match(/urn:li:activity:(\d+)/);
    if (match) return `urn:li:activity:${match[1]}`;
    
    return `post-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * save linked post
   */
  async saveLinkedPost(postData, depth) {
    const query = `
      INSERT INTO artifacts (
        source, 
        source_id, 
        author, 
        content, 
        posted_at, 
        raw_data, 
        status,
        relationship_depth
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (source, source_id) 
      DO UPDATE SET 
        author = EXCLUDED.author,
        content = EXCLUDED.content, 
        raw_data = EXCLUDED.raw_data,
        relationship_depth = LEAST(artifacts.relationship_depth, EXCLUDED.relationship_depth),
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
      "pending",
      depth
    ];

    try {
      const result = await db.pool.query(query, values);
      logger.info(`💾 linked post saved, id: ${result.rows[0].id}, depth: ${depth}`);
      return result.rows[0].id;
    } catch (err) {
      if (err.code === "23505") {
        logger.info(`📋 linked post already exists: ${postData.author}`);
      } else {
        logger.error(`❌ save linked post failed: ${err}`);
      }
      return null;
    }
  }

  /**
   * save relationship
   */
  async saveRelationship(sourcePostId, targetPostId, relationshipData) {
    const query = `
      INSERT INTO post_relationships (
        source_post_id,
        target_post_id,
        relationship_type,
        source_url,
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
      targetPostId,
      relationshipData.type,
      relationshipData.url,
      relationshipData.mentioned_user,
      relationshipData.text,
      relationshipData.context,
      relationshipData.extraction_method,
      relationshipData.confidence
    ];

    try {
      const result = await db.pool.query(query, values);
      logger.info(`🔗 relationship saved, id: ${result.rows[0].id}`);
      return result.rows[0].id;
    } catch (err) {
      logger.error(`❌ save relationship failed: ${err}`);
      return null;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info("🔒 linkedin relationship scraper closed");
    }
  }
}

async function main() {
  const scraper = new LinkedInRelationshipScraper(linkedinConfig);

  try {
    await scraper.init();
    await scraper.login();

    // example: scrape a specific post and its relationships
    const testUrl = "https://www.linkedin.com/feed/";
    await scraper.page.goto(testUrl);
    
    logger.info("🎯 start linkedin relationship scraper demo...");
    logger.info("this demo version will analyze relationships in feed");

  } catch (error) {
    logger.error("❌ linkedin relationship scraper failed:", error);
  } finally {
    await scraper.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("❌ linkedin relationship scraper execution failed:", err);
    process.exit(1);
  });
}

module.exports = { LinkedInRelationshipScraper }; 