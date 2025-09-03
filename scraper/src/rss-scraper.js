const Parser = require("rss-parser");
const https = require("https");
const http = require("http");
const logger = require("./logger");
const db = require("./db");
const { rssConfig } = require("./config");

class RSScraper {
  constructor(config) {
    this.config = config;
    this.parser = new Parser({
      timeout: 10000,
      customFields: {
        item: ["media:content", "media:thumbnail", "enclosure", "content:encoded", "dc:creator", "media:group"],
        feed: ["image"]
      },
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
      },
    });
  }

  /**
   * scrape all rss feeds
   */
  async scrapeAll() {
    try {
      logger.info("start RSS scrape task...");

      const results = [];
      for (const feed of this.config.feeds) {
        try {
          const articles = await this.scrapeFeed(feed);
          results.push({
            source: feed.name,
            count: articles.length,
            articles: articles,
          });

          // delay to avoid too many requests
          await this.delay(1000);
        } catch (error) {
          logger.error(`scrape ${feed.name} failed:`, error);
          results.push({
            source: feed.name,
            count: 0,
            error: error.message,
          });
        }
      }

      logger.info("RSS scrape task completed", {
        results: results.map((r) => ({ source: r.source, count: r.count })),
      });
      return results;
    } catch (error) {
      logger.error("RSS scrape task failed:", error);
      throw error;
    }
  }

  /**
   * Fetch RSS feed through Cloudflare proxy for blocked feeds
   */
  async fetchThroughProxy(url) {
    const proxyUrl = process.env.CLOUDFLARE_WORKER_URL;
    if (!proxyUrl) {
      throw new Error('CLOUDFLARE_WORKER_URL not configured');
    }

    return new Promise((resolve, reject) => {
      const targetUrl = `${proxyUrl}?url=${encodeURIComponent(url)}`;
      const protocol = targetUrl.startsWith('https:') ? https : http;
      
      const options = {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      };

      const req = protocol.get(targetUrl, options, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`Proxy request failed: ${res.statusCode} ${res.statusMessage}`));
          return;
        }

        let xmlData = '';
        res.on('data', (chunk) => {
          xmlData += chunk;
        });

        res.on('end', async () => {
          try {
            const feed = await this.parser.parseString(xmlData);
            resolve(feed);
          } catch (error) {
            reject(new Error(`Failed to parse RSS XML from proxy: ${error.message}`));
          }
        });
      });

      req.on('error', (error) => {
        reject(new Error(`Proxy request error: ${error.message}`));
      });

      req.setTimeout(10000, () => {
        req.destroy();
        reject(new Error('Proxy request timeout'));
      });
    });
  }

  /**
   * Fetch and clean RSS feed manually for feeds with encoding issues
   */
  async fetchAndCleanFeed(url) {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https:') ? https : http;
      
      const options = {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      };

      const req = protocol.get(url, options, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
          return;
        }

        let xmlData = '';
        res.on('data', (chunk) => {
          xmlData += chunk;
        });

        res.on('end', async () => {
          try {
            // Clean XML data - remove BOM and other problematic characters
            let cleanXml = xmlData.trim();
            
            // Remove BOM (Byte Order Mark)
            if (cleanXml.charCodeAt(0) === 0xFEFF) {
              cleanXml = cleanXml.slice(1);
            }
            
            // Remove other invisible characters before the first tag
            cleanXml = cleanXml.replace(/^[^\<]*/, '');
            
            const feed = await this.parser.parseString(cleanXml);
            resolve(feed);
          } catch (error) {
            reject(new Error(`Failed to parse cleaned XML: ${error.message}`));
          }
        });
      });

      req.on('error', (error) => {
        reject(new Error(`Request error: ${error.message}`));
      });

      req.setTimeout(10000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });
    });
  }

  /**
   * scrape a single rss feed with retry logic
   */
  async scrapeFeed(feedConfig) {
    const maxRetries = 3;
    let lastError;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        logger.info(`scraping RSS feed: ${feedConfig.name} - ${feedConfig.url} (attempt ${attempt}/${maxRetries})`);

        // For ConnectCRE feeds, add additional delay and try proxy
        if (feedConfig.name.includes('connectcre')) {
          await this.delay(2000 * attempt); // Progressive delay
          
          // Try proxy first for ConnectCRE feeds if available
          if (process.env.CLOUDFLARE_WORKER_URL && attempt === 1) {
            try {
              logger.info(`Trying proxy for ${feedConfig.name}...`);
              const feed = await this.fetchThroughProxy(feedConfig.url);
              logger.info(`RSS feed parsed successfully via proxy: ${feed.title}, total items: ${feed.items.length}`);
              
              const relevantArticles = await this.processFeedItems(feed.items, feedConfig);
              await this.saveFeedArticles(relevantArticles, feedConfig.name);
              return relevantArticles;
            } catch (proxyError) {
              logger.warn(`Proxy fetch failed for ${feedConfig.name}, falling back to direct:`, proxyError.message);
            }
          }
        }

        let feed;
        try {
          feed = await this.parser.parseURL(feedConfig.url);
        } catch (parseError) {
          // If direct parsing fails, try to fetch and clean the XML manually
          if (parseError.message.includes('Non-whitespace before first tag')) {
            logger.info(`Trying manual XML cleanup for ${feedConfig.name}...`);
            feed = await this.fetchAndCleanFeed(feedConfig.url);
          } else {
            throw parseError;
          }
        }

        logger.info(
          `RSS feed parsed successfully: ${feed.title}, total items: ${feed.items.length}`
        );

        const relevantArticles = await this.processFeedItems(feed.items, feedConfig);
        await this.saveFeedArticles(relevantArticles, feedConfig.name);
        return relevantArticles;

      } catch (error) {
        lastError = error;
        logger.warn(`scrape RSS feed attempt ${attempt} failed for ${feedConfig.name}:`, error.message);

        // Check if it's a 403 error and we should retry
        if (error.message.includes('Status code 403') && attempt < maxRetries) {
          logger.info(`Retrying ${feedConfig.name} after 403 error (attempt ${attempt + 1}/${maxRetries})`);
          await this.delay(3000 * attempt); // Wait before retry
          continue;
        }

        // For other errors, retry once more
        if (attempt < maxRetries) {
          logger.info(`Retrying ${feedConfig.name} after error (attempt ${attempt + 1}/${maxRetries})`);
          await this.delay(1000 * attempt);
          continue;
        }

        // If we've exhausted retries, throw the last error
        break;
      }
    }

    logger.error(`scrape RSS feed failed ${feedConfig.name} after ${maxRetries} attempts:`, lastError);
    throw lastError;
  }

  /**
   * Process feed items and filter relevant articles
   */
  async processFeedItems(items, feedConfig) {
    const relevantArticles = [];

    for (const item of items) {
      // filter real estate related content
      if (this.isRealEstateRelated(item, feedConfig)) {
        const article = await this.processArticle(item, feedConfig);
        if (article) {
          relevantArticles.push(article);
        }
      }
    }

    logger.info(
      `${feedConfig.name}: found ${relevantArticles.length} relevant real estate articles`
    );

    return relevantArticles;
  }

  /**
   * Save articles to database
   */
  async saveFeedArticles(articles, sourceName) {
    for (const article of articles) {
      await this.saveArticle(article, sourceName);
    }
  }

  /**
   * check if the article is related to real estate - Enhanced filtering
   */
  isRealEstateRelated(item, feedConfig) {
    const content = `${item.title || ""} ${item.content || ""} ${
      item.contentSnippet || ""
    } ${item.categories?.join(" ") || ""}`.toLowerCase();

    // ConnectCRE feeds are 100% real estate focused
    if (feedConfig.name.includes('connectcre')) {
      return true;
    }

    // Storeys is 100% real estate focused
    if (feedConfig.name === "storeys") {
      return true;
    }

    // For Daily Hive, be more selective
    if (feedConfig.name === "dailyhive") {
      // Must be in urbanized category OR contain strong real estate keywords
      const isUrbanized = item.link && item.link.includes("/urbanized/");
      if (!isUrbanized) {
        // If not in urbanized category, require strong real estate keywords
        const strongKeywords = [
          "real estate", "housing", "development", "condo", "apartment", 
          "rental", "property", "zoning", "affordable housing", "tower",
          "residential", "commercial", "mortgage", "listing", "home sales",
          "housing market", "property market", "real estate market"
        ];
        return strongKeywords.some(keyword => content.includes(keyword));
      }
      return true;
    }

    // Enhanced real estate keyword matching with scoring
    const primaryKeywords = [
      "real estate", "housing development", "property development", 
      "residential development", "commercial development", "condo", 
      "apartment", "rental", "housing market", "property market",
      "real estate market", "zoning", "affordable housing", "housing crisis"
    ];

    const secondaryKeywords = [
      "tower", "building", "construction", "mortgage", "listing", 
      "home sales", "property sales", "buyer", "seller", "rent",
      "lease", "investment property", "commercial property"
    ];

    const locationKeywords = [
      "vancouver", "burnaby", "richmond", "surrey", "coquitlam", 
      "north vancouver", "west vancouver", "metro vancouver",
      "toronto", "calgary", "ottawa", "montreal", "bc housing"
    ];

    // Calculate relevance score
    let score = 0;
    
    // Primary keywords are worth more
    primaryKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 2;
    });

    // Secondary keywords
    secondaryKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 1;
    });

    // Location keywords add context
    locationKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.5;
    });

    // Exclude non-real estate content
    const excludeKeywords = [
      "restaurant", "food", "dining", "concert", "music", "sports", 
      "hockey", "football", "entertainment", "movie", "festival",
      "weather", "traffic", "crime", "politics", "election"
    ];

    const hasExcluded = excludeKeywords.some(keyword => content.includes(keyword));
    if (hasExcluded && score < 3) {
      return false; // Exclude if it has excluded keywords and low real estate score
    }

    // Require minimum score for inclusion
    return score >= 2;
  }

  /**
   * Extract images from RSS item
   */
  extractImages(item) {
    const images = [];

    // Extract from media:content
    if (item['media:content']) {
      const mediaContent = Array.isArray(item['media:content']) ? item['media:content'] : [item['media:content']];
      mediaContent.forEach(media => {
        if (media.$ && media.$.url && media.$.medium === 'image') {
          images.push({
            url: media.$.url,
            type: media.$.type || 'image',
            width: parseInt(media.$.width) || null,
            height: parseInt(media.$.height) || null,
            source: 'media:content'
          });
        }
      });
    }

    // Extract from media:thumbnail
    if (item['media:thumbnail']) {
      const thumbnails = Array.isArray(item['media:thumbnail']) ? item['media:thumbnail'] : [item['media:thumbnail']];
      thumbnails.forEach(thumb => {
        if (thumb.$ && thumb.$.url) {
          images.push({
            url: thumb.$.url,
            type: 'image',
            width: parseInt(thumb.$.width) || null,
            height: parseInt(thumb.$.height) || null,
            source: 'media:thumbnail'
          });
        }
      });
    }

    // Extract from enclosure (for image attachments)
    if (item.enclosure && item.enclosure.type && item.enclosure.type.startsWith('image/')) {
      images.push({
        url: item.enclosure.url,
        type: item.enclosure.type,
        source: 'enclosure'
      });
    }

    // Extract from content:encoded or content HTML
    const contentHtml = item['content:encoded'] || item.content || '';
    if (contentHtml) {
      // Simple regex to find img tags
      const imgRegex = /<img[^>]+src="([^"]+)"[^>]*>/gi;
      let match;
      while ((match = imgRegex.exec(contentHtml)) !== null) {
        images.push({
          url: match[1],
          type: 'image',
          source: 'content-html'
        });
      }
    }

    // Remove duplicates and invalid URLs
    const uniqueImages = [];
    const seenUrls = new Set();
    
    images.forEach(img => {
      if (img.url && !seenUrls.has(img.url) && this.isValidImageUrl(img.url)) {
        seenUrls.add(img.url);
        uniqueImages.push(img);
      }
    });

    return uniqueImages;
  }

  /**
   * Check if URL is a valid image URL
   */
  isValidImageUrl(url) {
    try {
      const parsedUrl = new URL(url);
      const pathname = parsedUrl.pathname.toLowerCase();
      const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'];
      
      // Check if URL ends with valid image extension or contains image-related keywords
      return validExtensions.some(ext => pathname.includes(ext)) || 
             url.toLowerCase().includes('image') ||
             url.toLowerCase().includes('photo') ||
             url.toLowerCase().includes('picture');
    } catch {
      return false;
    }
  }

  /**
   * Get best image from extracted images (prioritize larger, better quality images)
   */
  getBestImage(images) {
    if (!images || images.length === 0) return null;

    // Prioritize by source quality
    const sourceWeight = {
      'media:content': 5,
      'media:thumbnail': 4,
      'enclosure': 3,
      'content-html': 2
    };

    // Sort images by quality factors
    const sortedImages = images.sort((a, b) => {
      // First by source quality
      const aWeight = sourceWeight[a.source] || 1;
      const bWeight = sourceWeight[b.source] || 1;
      if (aWeight !== bWeight) return bWeight - aWeight;

      // Then by size (if available)
      const aSize = (a.width || 0) * (a.height || 0);
      const bSize = (b.width || 0) * (b.height || 0);
      return bSize - aSize;
    });

    return sortedImages[0];
  }

  /**
   * process a single article
   */
  async processArticle(item, feedConfig) {
    try {
      // Extract images from RSS item
      const images = this.extractImages(item);
      const primaryImage = this.getBestImage(images);

      const article = {
        title: item.title,
        link: item.link,
        content: item.contentSnippet || item.content || "",
        fullContent: item["content:encoded"] || item.content || "",
        author: item["dc:creator"] || item.creator || "Unknown",
        published: item.pubDate ? new Date(item.pubDate) : new Date(),
        categories: item.categories || [],
        source_id: this.generateSourceId(item.link),
        images: images,
        primaryImage: primaryImage,
        raw_data: {
          title: item.title,
          link: item.link,
          pubDate: item.pubDate,
          creator: item["dc:creator"] || item.creator,
          categories: item.categories,
          content: item.content,
          contentSnippet: item.contentSnippet,
          guid: item.guid,
          'media:content': item['media:content'],
          'media:thumbnail': item['media:thumbnail'],
          enclosure: item.enclosure,
        },
      };

      return article;
    } catch (error) {
      logger.error("process article failed:", error);
      return null;
    }
  }

  /**
   * generate a unique source_id
   */
  generateSourceId(link) {
    if (!link) return null;

    // extract unique identifier from URL
    const url = new URL(link);
    return url.pathname.split("/").pop() || url.pathname;
  }

  /**
   * save article to database
   */
  async saveArticle(article, sourceName) {
    try {
      const query = `
        INSERT INTO artifacts (
          source, source_id, author, content, posted_at, raw_data, status, relevance_score, images, primary_image_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (source, source_id) DO UPDATE SET
          content = EXCLUDED.content,
          raw_data = EXCLUDED.raw_data,
          images = EXCLUDED.images,
          primary_image_url = EXCLUDED.primary_image_url,
          updated_at = NOW()
        RETURNING id;
      `;

      const values = [
        sourceName,
        article.source_id,
        article.author,
        article.content,
        article.published,
        JSON.stringify(article.raw_data),
        "pending",
        this.calculateRelevanceScore(article),
        JSON.stringify(article.images || []),
        article.primaryImage ? article.primaryImage.url : null,
      ];

      const result = await db.pool.query(query, values);

      if (result.rows.length > 0) {
        logger.info(
          `article saved: ${article.title} (ID: ${result.rows[0].id})`
        );
      }
    } catch (error) {
      if (error.code === "23505") {
        // duplicate key error
        logger.info(`📋 article already exists, skip: ${article.title}`);
      } else {
        logger.error("save article to database failed:", error);
      }
    }
  }

  /**
   * calculate enhanced relevance score for real estate content
   */
  calculateRelevanceScore(article) {
    let score = 0.3; // lower base score, earn points through relevance

    const content = `${article.title} ${article.content}`.toLowerCase();

    // Premium real estate keywords (highest value)
    const premiumKeywords = [
      "development", "new development", "housing development", "tower", 
      "residential tower", "commercial development", "affordable housing",
      "housing crisis", "market analysis", "real estate market", "property market"
    ];

    // Location-specific keywords (high value for local market)
    const locationKeywords = [
      "vancouver", "burnaby", "richmond", "surrey", "coquitlam",
      "north vancouver", "west vancouver", "metro vancouver", "bc",
      "toronto", "calgary", "ottawa", "montreal", "gta"
    ];

    // Financial/Investment keywords (high value for business intelligence)
    const financialKeywords = [
      "million", "billion", "investment", "sale", "purchase", "acquisition",
      "financing", "mortgage", "price", "cost", "budget", "funding"
    ];

    // Industry-specific keywords (medium-high value)
    const industryKeywords = [
      "zoning", "rezoning", "planning", "permit", "approval", "construction",
      "developer", "builder", "architect", "broker", "realtor", "listing"
    ];

    // Property type keywords (medium value)
    const propertyKeywords = [
      "condo", "apartment", "rental", "office", "retail", "industrial",
      "warehouse", "mixed-use", "commercial", "residential"
    ];

    // Calculate weighted scores
    premiumKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.15;
    });

    locationKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.12;
    });

    financialKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.10;
    });

    industryKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.08;
    });

    propertyKeywords.forEach(keyword => {
      if (content.includes(keyword)) score += 0.05;
    });

    // Bonus for article quality indicators
    if (article.content.length > 800) {
      score += 0.1; // Longer, more detailed articles
    }

    if (article.content.length > 1500) {
      score += 0.1; // Very comprehensive articles
    }

    // Bonus for title relevance (title keywords are more important)
    const title = article.title.toLowerCase();
    if (premiumKeywords.some(keyword => title.includes(keyword))) {
      score += 0.1;
    }

    // Bonus for recent content (more valuable for market intelligence)
    const daysSincePublished = (new Date() - article.published) / (1000 * 60 * 60 * 24);
    if (daysSincePublished <= 7) {
      score += 0.05; // Recent news is more valuable
    }

    // ensure the score is between 0 and 1
    return Math.min(Math.max(score, 0), 1);
  }

  /**
   * delay function
   */
  async delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

/**
 * main function
 */
async function main() {
  try {
    const scraper = new RSScraper(rssConfig);
    const results = await scraper.scrapeAll();

    console.log("\n=== RSS scrape results ===");
    results.forEach((result) => {
      if (result.error) {
        console.log(`❌ ${result.source}: failed - ${result.error}`);
      } else {
        console.log(`✅ ${result.source}: ${result.count} articles`);
      }
    });

    process.exit(0);
  } catch (error) {
    logger.error("RSS scrape main program failed:", error);
    process.exit(1);
  }
}

// if run directly
if (require.main === module) {
  main();
}

module.exports = RSScraper;
