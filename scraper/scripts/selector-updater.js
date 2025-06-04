const { chromium } = require('playwright');
const { linkedinConfig } = require('../src/config');
const logger = require('../src/logger');
const fs = require('fs').promises;
const yaml = require('js-yaml');

class SmartSelectorUpdater {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.discoveredSelectors = {};
  }

  async init() {
    try {
      logger.info('Starting smart selector updater...');
      
      this.browser = await chromium.launch({
        headless: false,
        slowMo: 100
      });
      
      this.context = await this.browser.newContext({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 }
      });
      
      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);
      
      logger.info('Smart selector updater started successfully');
    } catch (error) {
      logger.error('Failed to start:', error);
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
      
      await this.page.waitForTimeout(5000);
      logger.info('Login completed');
    } catch (error) {
      logger.error('Login failed:', error);
      throw error;
    }
  }

  async discoverActiveSelectors() {
    try {
      console.log('\n🔍 ===== Smart selector discovery =====\n');
      
      // 等待页面完全加载
      await this.page.waitForSelector('[data-id^="urn:li:activity"]', { timeout: 10000 });
      
      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      console.log(`📊 Found ${posts.length} posts for analysis\n`);
      
      if (posts.length > 0) {
        const samplePost = posts[0];
        await this.analyzePostStructure(samplePost);
        await this.discoverAllPossibleSelectors(samplePost);
      }
      
      return this.discoveredSelectors;
      
    } catch (error) {
      logger.error('Selector discovery failed:', error);
      return {};
    }
  }

  async analyzePostStructure(post) {
    try {
      console.log('🔍 Analyzing post DOM structure...\n');
      
      // 获取帖子的完整HTML结构
      const postHTML = await post.innerHTML();
      
      // 分析常见的LinkedIn class patterns
      const classPatterns = [
        'update-components-actor',
        'feed-shared-actor',
        'update-components-text',
        'feed-shared-text',
        'social-counts',
        'update-components-image',
        'feed-shared-image',
        'update-components-article',
        'feed-shared-article'
      ];
      
      for (const pattern of classPatterns) {
        const matches = postHTML.match(new RegExp(`class="[^"]*${pattern}[^"]*"`, 'g'));
        if (matches) {
          console.log(`🎯 Found ${pattern} related classes: ${matches.length} classes`);
          matches.slice(0, 3).forEach(match => console.log(`   ${match}`));
        }
      }
      
    } catch (error) {
      console.error('Structure analysis failed:', error);
    }
  }

  async discoverAllPossibleSelectors(post) {
    try {
      console.log('\n🔍 Smart discovery of all possible selectors...\n');
      
      const selectorTests = {
        // Author information
        author: [
          '.update-components-actor__title',
          '.update-components-actor__name',
          '.feed-shared-actor__name',
          '[data-control-name="actor_name"]',
          '.update-components-actor__title .ember-view',
          '.update-components-actor__title span',
          'span[aria-hidden="true"]:first-child',
          '.update-components-actor__meta span:first-child'
        ],
        
        // Avatar
        author_avatar: [
          '.update-components-actor__avatar img',
          '.feed-shared-actor__avatar img',
          '.update-components-actor img',
          'img[alt*="profile photo"]',
          'img[alt*="avatar"]'
        ],
        
        // Job/Company
        author_title: [
          '.update-components-actor__description',
          '.feed-shared-actor__sub-description', 
          '.update-components-actor__meta',
          '.update-components-actor__subtitle'
        ],
        
        // Content
        content: [
          '.update-components-text',
          '.feed-shared-text',
          '.update-components-article',
          '.feed-shared-update-v2__description-wrapper',
          '.update-components-text .break-words',
          '.feed-shared-text .break-words'
        ],
        
        // Time
        timestamp: [
          'time[datetime]',
          '.update-components-actor__sub-description time',
          '.feed-shared-actor__sub-description time',
          'time',
          '[data-test-id="main-feed-activity-card"] time',
          '.update-components-actor__meta time'
        ],
        
        // Interaction data
        likes: [
          '[data-control-name="reactions_count"]',
          '.social-counts-reactions__count',
          '[aria-label*="reaction"]',
          '.social-counts-reactions',
          'button[aria-label*="Like"]',
          'button[aria-label*="reactions"]'
        ],
        
        comments: [
          '[data-control-name="comments_count"]',
          '.social-counts-comments__count',
          '[aria-label*="comment"]',
          '.social-counts-comments',
          'button[aria-label*="Comment"]'
        ],
        
        shares: [
          '[data-control-name="share_count"]',
          '.social-counts-shares__count',
          'button[aria-label*="Share"]',
          '.social-counts-shares'
        ],
        
        // 媒体
        images: [
          '.update-components-image img',
          '.feed-shared-image img',
          'img[alt*="post image"]',
          '.update-components-image__container img'
        ],
        
        videos: [
          'video',
          '.video-thumbnail',
          '[data-test-id*="video"]',
          '.update-components-video'
        ],
        
        // 链接
        link: [
          '.update-components-article__link',
          '.feed-shared-article__link',
          'a[href*="linkedin.com/posts"]',
          '.update-components-article a'
        ],
        
        link_title: [
          '.update-components-article__title',
          '.feed-shared-article__title',
          '.update-components-article__meta-title'
        ],
        
        // 标签
        hashtags: [
          'a[href*="/hashtag/"]',
          'a[href*="hashtag"]'
        ]
      };
      
      const workingSelectors = {};
      
      for (const [field, selectors] of Object.entries(selectorTests)) {
        console.log(`\n🔍 Testing ${field} field selectors:`);
        workingSelectors[field] = [];
        
        for (const selector of selectors) {
          try {
            const elements = await post.$$(selector);
            if (elements.length > 0) {
              // 测试第一个元素是否有有用的内容
              const firstElement = elements[0];
              let hasContent = false;
              
              if (selector.includes('img')) {
                const src = await firstElement.getAttribute('src');
                hasContent = src && src.length > 10;
              } else {
                const text = await firstElement.textContent();
                hasContent = text && text.trim().length > 0;
              }
              
              if (hasContent) {
                console.log(`   ✅ ${selector} (found ${elements.length} elements)`);
                workingSelectors[field].push({
                  selector,
                  count: elements.length,
                  priority: this.calculateSelectorPriority(selector, field)
                });
              } else {
                console.log(`   ⚠️  ${selector} (found ${elements.length} elements, but no content)`);
              }
            } else {
              console.log(`   ❌ ${selector} (no elements found)`);
            }
          } catch (error) {
            console.log(`   💥 ${selector} (selector error)`);
          }
        }
        
        // 按优先级排序
        workingSelectors[field].sort((a, b) => b.priority - a.priority);
      }
      
      this.discoveredSelectors = workingSelectors;
      return workingSelectors;
      
    } catch (error) {
      console.error('Selector discovery failed:', error);
      return {};
    }
  }

  calculateSelectorPriority(selector, field) {
    let priority = 0;
    
    // 基于选择器特异性
    if (selector.includes('[data-')) priority += 10;
    if (selector.includes('update-components')) priority += 8;
    if (selector.includes('feed-shared')) priority += 6;
    if (selector.includes('time[datetime]')) priority += 15;
    if (selector.includes('aria-label')) priority += 7;
    
    // 基于字段类型调整
    if (field === 'timestamp' && selector.includes('time')) priority += 10;
    if (field === 'author' && selector.includes('actor__title')) priority += 10;
    if (field === 'content' && selector.includes('text')) priority += 8;
    
    return priority;
  }

  async generateUpdatedConfig() {
    try {
      console.log('\n📝 Generating updated selector configuration...\n');
      
      const updatedConfig = {
        linkedin: {
          post: {
            container: "[data-id^='urn:li:activity']"
          }
        }
      };
      
      for (const [field, selectors] of Object.entries(this.discoveredSelectors)) {
        if (selectors.length > 0) {
          // 选择优先级最高的选择器，或者组合多个选择器
          const topSelectors = selectors.slice(0, 3).map(s => s.selector);
          updatedConfig.linkedin.post[field] = topSelectors.join(', ');
          
          console.log(`📝 ${field}: ${updatedConfig.linkedin.post[field]}`);
        }
      }
      
      // 保存到文件
      const yamlStr = yaml.dump(updatedConfig, { 
        indent: 2,
        lineWidth: 120,
        quotingType: '"'
      });
      
      await fs.writeFile('../config/selectors-updated.yml', yamlStr);
      console.log('\n✅ Updated selector configuration saved to: config/selectors-updated.yml\n');
      
      return updatedConfig;
      
    } catch (error) {
      console.error('Configuration generation failed:', error);
      return null;
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Smart selector updater closed');
    }
  }
}

async function main() {
  const updater = new SmartSelectorUpdater(linkedinConfig);
  
  try {
    await updater.init();
    await updater.loginWithCookie();
    
    const selectors = await updater.discoverActiveSelectors();
    const config = await updater.generateUpdatedConfig();
    
    console.log('\n🎉 Smart selector discovery completed!');
    console.log('📊 Number of working selectors found:');
    
    for (const [field, selectorList] of Object.entries(selectors)) {
      if (selectorList.length > 0) {
        console.log(`   ${field}: ${selectorList.length} working selectors`);
      }
    }
    
  } catch (error) {
    logger.error('Smart selector update failed:', error);
  } finally {
    await updater.close();
  }
}

if (require.main === module) {
  main().catch(err => {
    logger.error('Script execution failed:', err);
    process.exit(1);
  });
}

module.exports = { SmartSelectorUpdater }; 