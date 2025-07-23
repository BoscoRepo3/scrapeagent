const Parser = require("rss-parser");
const logger = require("./logger");
const db = require("./db");
const { rssConfig } = require("./config");

class RSScraper {
  constructor(config) {
    this.config = config;
    this.parser = new Parser({
      timeout: 10000,
      customFields: {
        item: ["media:content", "content:encoded", "dc:creator"],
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
   * scrape a single rss feed
   */
  async scrapeFeed(feedConfig) {
    try {
      logger.info(`scraping RSS feed: ${feedConfig.name} - ${feedConfig.url}`);

      const feed = await this.parser.parseURL(feedConfig.url);
      logger.info(
        `RSS feed parsed successfully: ${feed.title}, total items: ${feed.items.length}`
      );

      const relevantArticles = [];

      for (const item of feed.items) {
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

      // save to database
      for (const article of relevantArticles) {
        await this.saveArticle(article, feedConfig.name);
      }

      return relevantArticles;
    } catch (error) {
      logger.error(`scrape RSS feed failed ${feedConfig.name}:`, error);
      throw error;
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
   * process a single article
   */
  async processArticle(item, feedConfig) {
    try {
      const article = {
        title: item.title,
        link: item.link,
        content: item.contentSnippet || item.content || "",
        fullContent: item["content:encoded"] || item.content || "",
        author: item["dc:creator"] || item.creator || "Unknown",
        published: item.pubDate ? new Date(item.pubDate) : new Date(),
        categories: item.categories || [],
        source_id: this.generateSourceId(item.link),
        raw_data: {
          title: item.title,
          link: item.link,
          pubDate: item.pubDate,
          creator: item["dc:creator"] || item.creator,
          categories: item.categories,
          content: item.content,
          contentSnippet: item.contentSnippet,
          guid: item.guid,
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
          source, source_id, author, content, posted_at, raw_data, status, relevance_score
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (source, source_id) DO UPDATE SET
          content = EXCLUDED.content,
          raw_data = EXCLUDED.raw_data,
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
