const { chromium } = require('playwright');
const { linkedinConfig } = require('../src/config');
const logger = require('../src/logger');

class LinkedInComprehensiveDebugger {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  async init() {
    try {
      logger.info('启动LinkedIn全面调试器...');
      this.browser = await chromium.launch({
        headless: false,
        slowMo: 500
      });
      this.context = await this.browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/96.0.4664.110 Safari/537.36',
        viewport: { width: 1280, height: 800 }
      });
      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(30000);
      logger.info('调试器启动成功');
    } catch (error) {
      logger.error('调试器启动失败:', error);
      throw error;
    }
  }

  async loginWithCookie() {
    try {
      logger.info('Cookie登录中...');
      const cookies = JSON.parse(this.config.cookie);
      await this.context.addCookies(cookies);
      
      await this.page.goto('https://www.linkedin.com/feed/', { 
        waitUntil: 'domcontentloaded',
        timeout: 30000 
      });
      
      await this.page.waitForTimeout(5000);
      logger.info('登录完成');
    } catch (error) {
      logger.error('登录失败:', error);
      throw error;
    }
  }

  async analyzeComprehensiveFeedStructure() {
    try {
      console.log('\n🔍 ===== LinkedIn Feed 全面结构分析 =====\n');
      
      // 等待页面完全加载
      await this.page.waitForTimeout(5000);
      
      // 分析帖子容器
      const posts = await this.page.$$('[data-id^="urn:li:activity"]');
      console.log(`📊 找到 ${posts.length} 个帖子\n`);
      
      if (posts.length > 0) {
        for (let i = 0; i < Math.min(3, posts.length); i++) {
          console.log(`\n🔍 ===== 分析第 ${i + 1} 个帖子 =====`);
          await this.analyzePostDetails(posts[i], i + 1);
        }
      }
      
      console.log('\n🚀 按 Ctrl+C 停止分析或等待自动关闭...');
      await this.page.waitForTimeout(60000); // 等待1分钟
      
    } catch (error) {
      logger.error('分析失败:', error);
      throw error;
    }
  }

  async analyzePostDetails(post, index) {
    try {
      const postData = {};
      
      // 1. 基本信息
      console.log('\n📝 基本信息:');
      const postId = await post.getAttribute('data-id');
      console.log(`   帖子ID: ${postId}`);
      postData.id = postId;
      
      // 2. 作者信息
      console.log('\n👤 作者信息:');
      const authorSelectors = [
        '.update-components-actor__title',
        '.update-components-actor__name', 
        '.feed-shared-actor__name',
        '[data-control-name="actor_name"]',
        '.update-components-actor__title .ember-view',
        'span[aria-hidden="true"]'
      ];
      
      for (const selector of authorSelectors) {
        const element = await post.$(selector);
        if (element) {
          const text = await element.textContent();
          if (text && text.trim()) {
            console.log(`   ✅ 作者 (${selector}): "${text.trim()}"`);
            postData.author = text.trim();
            break;
          }
        }
      }
      
      // 3. 作者头像
      const avatarElement = await post.$('.update-components-actor__avatar img, .feed-shared-actor__avatar img');
      if (avatarElement) {
        const avatarSrc = await avatarElement.getAttribute('src');
        console.log(`   头像: ${avatarSrc}`);
        postData.authorAvatar = avatarSrc;
      }
      
      // 4. 作者职位和公司
      const titleElement = await post.$('.update-components-actor__description, .feed-shared-actor__sub-description');
      if (titleElement) {
        const title = await titleElement.textContent();
        console.log(`   职位/公司: ${title?.trim()}`);
        postData.authorTitle = title?.trim();
      }
      
      // 5. 帖子内容
      console.log('\n📄 帖子内容:');
      const contentSelectors = [
        '.update-components-text',
        '.feed-shared-text',
        '.update-components-article',
        '.feed-shared-update-v2__description-wrapper',
        '.ember-view .update-components-text'
      ];
      
      for (const selector of contentSelectors) {
        const element = await post.$(selector);
        if (element) {
          const text = await element.textContent();
          if (text && text.trim()) {
            console.log(`   ✅ 内容 (${selector}): "${text.trim().substring(0, 100)}..."`);
            postData.content = text.trim();
            break;
          }
        }
      }
      
      // 6. 时间戳
      console.log('\n⏰ 时间信息:');
      const timeSelectors = [
        'time[datetime]',
        '.update-components-actor__sub-description time',
        '.feed-shared-actor__sub-description time',
        '[data-test-id="main-feed-activity-card"] time'
      ];
      
      for (const selector of timeSelectors) {
        const element = await post.$(selector);
        if (element) {
          const datetime = await element.getAttribute('datetime');
          const text = await element.textContent();
          if (datetime || text) {
            console.log(`   ✅ 时间 (${selector}): datetime="${datetime}" text="${text?.trim()}"`);
            postData.timestamp = datetime || text?.trim();
            break;
          }
        }
      }
      
      // 7. 互动数据 (点赞、评论、分享)
      console.log('\n💬 互动信息:');
      
      // 点赞数
      const likeElement = await post.$('[data-control-name="reactions_count"], .social-counts-reactions__count');
      if (likeElement) {
        const likes = await likeElement.textContent();
        console.log(`   👍 点赞: ${likes?.trim()}`);
        postData.likes = likes?.trim();
      }
      
      // 评论数
      const commentElement = await post.$('[data-control-name="comments_count"], .social-counts-comments__count');
      if (commentElement) {
        const comments = await commentElement.textContent();
        console.log(`   💬 评论: ${comments?.trim()}`);
        postData.comments = comments?.trim();
      }
      
      // 分享数
      const shareElement = await post.$('[data-control-name="share_count"], .social-counts-shares__count');
      if (shareElement) {
        const shares = await shareElement.textContent();
        console.log(`   🔄 分享: ${shares?.trim()}`);
        postData.shares = shares?.trim();
      }
      
      // 8. 媒体内容
      console.log('\n🖼️ 媒体内容:');
      
      // 图片
      const images = await post.$$('.update-components-image img, .feed-shared-image img');
      if (images.length > 0) {
        console.log(`   📸 图片: ${images.length} 张`);
        const imageSrcs = [];
        for (const img of images) {
          const src = await img.getAttribute('src');
          if (src) imageSrcs.push(src);
        }
        postData.images = imageSrcs;
      }
      
      // 视频
      const videos = await post.$$('video, .video-thumbnail');
      if (videos.length > 0) {
        console.log(`   🎥 视频: ${videos.length} 个`);
        postData.hasVideo = true;
      }
      
      // 9. 链接和文章
      console.log('\n🔗 链接信息:');
      const linkElement = await post.$('.update-components-article__link, .feed-shared-article__link');
      if (linkElement) {
        const href = await linkElement.getAttribute('href');
        const linkTitle = await linkElement.textContent();
        console.log(`   🔗 链接: ${href}`);
        console.log(`   📰 标题: ${linkTitle?.trim()}`);
        postData.link = href;
        postData.linkTitle = linkTitle?.trim();
      }
      
      // 10. 标签和话题
      console.log('\n🏷️ 标签信息:');
      const hashtags = await post.$$('a[href*="/hashtag/"]');
      if (hashtags.length > 0) {
        const hashtagTexts = [];
        for (const tag of hashtags) {
          const text = await tag.textContent();
          if (text) hashtagTexts.push(text.trim());
        }
        console.log(`   #️⃣ 标签: ${hashtagTexts.join(', ')}`);
        postData.hashtags = hashtagTexts;
      }
      
      // 11. 帖子类型
      console.log('\n📝 帖子类型:');
      if (postData.images && postData.images.length > 0) {
        console.log(`   📸 类型: 图片帖子`);
        postData.type = 'image';
      } else if (postData.hasVideo) {
        console.log(`   🎥 类型: 视频帖子`);
        postData.type = 'video';
      } else if (postData.link) {
        console.log(`   🔗 类型: 链接分享`);
        postData.type = 'link';
      } else {
        console.log(`   📝 类型: 文本帖子`);
        postData.type = 'text';
      }
      
      // 12. 输出完整数据结构
      console.log('\n📊 提取的完整数据:');
      console.log(JSON.stringify(postData, null, 2));
      
      console.log('\n' + '='.repeat(80));
      
    } catch (error) {
      console.error(`分析第${index}个帖子时出错:`, error);
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('调试器已关闭');
    }
  }
}

async function main() {
  const analyzer = new LinkedInComprehensiveDebugger(linkedinConfig);
  
  try {
    await analyzer.init();
    
    if (linkedinConfig.cookie) {
      await analyzer.loginWithCookie();
    }
    
    await analyzer.analyzeComprehensiveFeedStructure();
    
  } catch (error) {
    logger.error('分析失败:', error);
  } finally {
    await analyzer.close();
  }
}

main().catch(err => {
  logger.error('脚本执行失败:', err);
  process.exit(1);
}); 