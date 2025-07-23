const nodemailer = require('nodemailer');
require('dotenv').config();

async function testEmailConfiguration() {
  console.log('🧪 Testing Email Configuration...');
  
  // Gmail App Password (remove spaces from: grau yqim zskg ujgc)
  const gmailAppPassword = process.env.EMAIL_PASS || 'grauyqimzskgujgc';
  
  console.log('📧 使用Gmail应用专用密码...');
  console.log('📧 邮箱:', process.env.EMAIL_USER || 'boscozeng2023@gmail.com');
  console.log('📧 密码长度:', gmailAppPassword.length);
  
  // 使用Gmail App Password
  const gmailTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER || 'boscozeng2023@gmail.com',
      pass: gmailAppPassword
    }
  });
  
  const testEmail = {
    from: process.env.EMAIL_USER || 'boscozeng2023@gmail.com',
    to: 'bosco@terradots.aplexi.ai',
    subject: 'GGAI Integration Test - ScrapeAgent',
    html: `
      <h2>✅ Gmail应用专用密码测试成功</h2>
      <p>这是一封测试邮件，验证GGAI集成的邮件功能。</p>
      <p><strong>发送时间:</strong> ${new Date().toISOString()}</p>
      <p><strong>发送方:</strong> boscozeng2023@gmail.com</p>
      <p><strong>接收方:</strong> bosco@terradots.aplexi.ai</p>
      <p>如果您收到这封邮件，说明Gmail应用专用密码配置成功！</p>
      <hr>
      <p><em>ScrapeAgent GGAI Integration Test</em></p>
    `
  };
  
  console.log('📧 Sending test email...');
  try {
    const info = await gmailTransporter.sendMail(testEmail);
    console.log('✅ Gmail应用专用密码测试成功!');
    console.log('📧 Message ID:', info.messageId);
    console.log('📧 Response:', info.response);
    return true;
  } catch (error) {
    console.log('❌ Gmail应用专用密码测试失败:', error.message);
    console.log('🔧 请检查:');
    console.log('1. 应用专用密码是否正确: grauyqimzskgujgc');
    console.log('2. 两步验证是否已开启');
    console.log('3. 邮箱地址是否正确');
    return false;
  }
}

if (require.main === module) {
  testEmailConfiguration().catch(console.error);
}

module.exports = testEmailConfiguration; 