const nodemailer = require('nodemailer');

async function createTempEmailTest() {
  console.log('🧪 Creating temporary email test...');
  
  try {
    // Create a test account
    const testAccount = await nodemailer.createTestAccount();
    console.log('✅ Test account created:', testAccount.user);
    
    // Create transporter
    const transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    
    // Send test email
    const info = await transporter.sendMail({
      from: testAccount.user,
      to: 'bosco@terradots.aplexi.ai',
      subject: 'GGAI Test Email - ScrapeAgent Integration',
      html: `
        <h2>🧪 Test Email from ScrapeAgent</h2>
        <p>This is a test email to verify the GGAI integration functionality.</p>
        <p><strong>Note:</strong> This is sent from a temporary test account.</p>
        <p>Time: ${new Date().toISOString()}</p>
        <p>For production use, please set up Gmail App Password.</p>
      `
    });
    
    console.log('✅ Test email sent successfully!');
    console.log('📧 Preview URL:', nodemailer.getTestMessageUrl(info));
    console.log('📝 Message ID:', info.messageId);
    
    return {
      success: true,
      previewUrl: nodemailer.getTestMessageUrl(info),
      messageId: info.messageId,
      testAccount: testAccount.user
    };
    
  } catch (error) {
    console.error('❌ Test email failed:', error);
    return { success: false, error: error.message };
  }
}

if (require.main === module) {
  createTempEmailTest().catch(console.error);
}

module.exports = createTempEmailTest; 