const LinkedInCookieHelper = require('./scraper/src/cookie-helper.js');
const logger = require('./scraper/src/logger.js');
const fs = require('fs');
const path = require('path');

class EnhancedCookieManager {
  constructor() {
    this.helper = new LinkedInCookieHelper();
  }

  async checkEnvironment() {
    logger.info('🔍 检查环境配置...');
    
    // 检查.env文件
    const envPath = path.join(__dirname, '.env');
    if (!fs.existsSync(envPath)) {
      logger.error('❌ 未找到.env文件，请先创建.env文件');
      return false;
    }

    // 检查LinkedIn凭据
    const envContent = fs.readFileSync(envPath, 'utf8');
    const hasUsername = envContent.includes('LINKEDIN_USERNAME=') || envContent.includes('LI_USERNAME=');
    const hasPassword = envContent.includes('LINKEDIN_PASSWORD=') || envContent.includes('LI_PASSWORD=');
    
    if (!hasUsername || !hasPassword) {
      logger.error('❌ .env文件中缺少LinkedIn凭据');
      logger.info('请确保.env文件包含以下配置:');
      logger.info('LINKEDIN_USERNAME=your_linkedin_email');
      logger.info('LINKEDIN_PASSWORD=your_linkedin_password');
      return false;
    }

    logger.info('✅ 环境配置检查通过');
    return true;
  }

  async getCookiesAndUpdate() {
    try {
      // 环境检查
      const envOk = await this.checkEnvironment();
      if (!envOk) {
        return false;
      }

      logger.info('🚀 启动Cookie获取流程...');
      logger.info('📋 流程说明:');
      logger.info('  1. 将打开LinkedIn登录页面');
      logger.info('  2. 自动填写用户名密码');
      logger.info('  3. 如遇验证码，请手动完成后按回车继续');
      logger.info('  4. 自动获取并保存cookies到.env文件');
      
      await this.helper.init();
      const cookies = await this.helper.loginAndSaveCookies();
      
      logger.info('🎉 Cookie获取成功！');
      logger.info(`📊 获取到 ${cookies.length} 个cookies`);
      
      return true;
      
    } catch (error) {
      logger.error('❌ Cookie获取失败:', error.message);
      return false;
    } finally {
      await this.helper.close();
    }
  }

  async testCookies() {
    logger.info('🧪 测试cookie有效性...');
    
    try {
      // 使用mark3 scraper测试cookie
      const { ImprovedLinkedInScraper } = require('./scraper/src/mark3-linkedin-improved.js');
      const { linkedinConfig } = require('./scraper/src/config.js');
      
      // 强制使用headless模式进行快速测试
      process.env.BROWSER_HEADLESS = 'true';
      
      const scraper = new ImprovedLinkedInScraper(linkedinConfig);
      
      await scraper.init();
      
      // 仅测试cookie登录（不进行完整爬取）
      if (scraper.config.cookie) {
        logger.info('🍪 开始测试cookie登录...');
        
        const cookies = JSON.parse(scraper.config.cookie);
        await scraper.context.addCookies(cookies);
        
        await scraper.page.goto("https://www.linkedin.com/feed/", {
          waitUntil: "domcontentloaded",
          timeout: 30000
        });
        
        await scraper.safeWaitForTimeout(2000, "cookie test");
        
        // 检查是否成功登录
        const isLoggedIn = await scraper.page.evaluate(() => {
          return !document.querySelector('.nav__button-secondary') &&
                 !document.querySelector('h1')?.textContent?.includes('Welcome Back') &&
                 !document.querySelector('h1')?.textContent?.includes('欢迎回来');
        });
        
        if (isLoggedIn) {
          logger.info('✅ Cookie测试成功 - LinkedIn登录正常');
        } else {
          logger.warn('⚠️ Cookie可能已过期 - 建议重新获取');
        }
        
      } else {
        logger.warn('⚠️ 未找到cookie配置');
      }
      
      await scraper.close();
      return true;
      
    } catch (error) {
      logger.error('❌ Cookie测试失败:', error.message);
      return false;
    }
  }
}

// 主函数
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'update';
  
  const manager = new EnhancedCookieManager();
  
  switch (command) {
    case 'update':
    case 'get':
      logger.info('🍪 开始获取并更新LinkedIn cookies...');
      const success = await manager.getCookiesAndUpdate();
      if (success) {
        logger.info('✅ Cookie更新完成！现在可以运行爬虫了');
        
        // 询问是否测试
        logger.info('🧪 是否测试cookie有效性？(按回车测试，Ctrl+C取消)');
        await new Promise(resolve => {
          process.stdin.once('data', resolve);
        });
        
        await manager.testCookies();
      }
      break;
      
    case 'test':
      logger.info('🧪 测试现有cookies...');
      await manager.testCookies();
      break;
      
    case 'help':
    default:
      logger.info('🍪 LinkedIn Cookie管理器');
      logger.info('');
      logger.info('使用方法:');
      logger.info('  node cookie-manager.js update   # 获取新cookies并更新.env文件');
      logger.info('  node cookie-manager.js test     # 测试现有cookies是否有效');
      logger.info('  node cookie-manager.js help     # 显示帮助信息');
      break;
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = EnhancedCookieManager; 