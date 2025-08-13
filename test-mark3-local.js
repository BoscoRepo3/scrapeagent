const { ImprovedLinkedInScraper } = require('./scraper/src/mark3-linkedin-improved.js');
const { linkedinConfig } = require('./scraper/src/config.js');

async function testMark3Local() {
    console.log('🧪 测试修复后的mark3 LinkedIn scraper...');
    
    // 强制本地环境
    process.env.BROWSER_HEADLESS = 'false'; // 显示浏览器窗口用于调试
    
    const scraper = new ImprovedLinkedInScraper(linkedinConfig);
    
    try {
        console.log('1. 初始化浏览器...');
        await scraper.init();
        console.log('✅ 浏览器初始化成功');
        
        console.log('2. 尝试登录LinkedIn...');
        await scraper.loginWithCookieOrCredentials();
        console.log('✅ LinkedIn登录成功');
        
        console.log('3. 测试完成，关闭浏览器...');
        await scraper.close();
        console.log('✅ 测试成功完成！');
        
    } catch (error) {
        console.error('❌ 测试失败:', error.message);
        await scraper.close();
        process.exit(1);
    }
}

testMark3Local().catch(console.error); 