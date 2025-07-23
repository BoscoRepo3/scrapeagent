const PromotionService = require('./promotion-script');
const logger = require('../src/logger');

async function testGGAIIntegration() {
  logger.info('🧪 Testing GGAI Integration...');
  
  const service = new PromotionService();
  
  try {
    // Test 1: Check approved artifacts
    logger.info('📋 Checking approved artifacts...');
    const artifacts = await service.getApprovedUnpromotedArtifacts();
    logger.info(`Found ${artifacts.length} approved artifacts ready for promotion`);
    
    if (artifacts.length === 0) {
      logger.warn('⚠️ No approved artifacts found. Create some test data first.');
      return;
    }
    
    // Test 2: Check configuration
    logger.info('⚙️ Checking configuration...');
    if (!process.env.GG_API_KEY) {
      logger.warn('⚠️ GG_API_KEY not set - GGAI promotion will be skipped');
    } else {
      logger.info('✅ GGAI API key configured');
    }
    
    if (!process.env.TERRATONE_API_KEY) {
      logger.warn('⚠️ TERRATONE_API_KEY not set - Terratone promotion will be skipped');
    } else {
      logger.info('✅ Terratone API key configured');
    }
    
    // Test 3: Check promotion log structure
    logger.info('📊 Checking promotion log...');
    const stats = await service.getPromotionStats();
    logger.info('Current promotion statistics:');
    console.table(stats);
    
    // Test 4: Dry run - just format the data without sending
    logger.info('🔍 Testing data formatting...');
    const testArtifact = artifacts[0];
    
    // Test GGAI payload formatting
    const ggaiPayload = {
      id: `scrapeagent_${testArtifact.id}`,
      source: testArtifact.source,
      sourceId: testArtifact.source_id,
      author: testArtifact.author,
      content: testArtifact.content,
      postedAt: testArtifact.posted_at,
      relevanceScore: testArtifact.relevance_score,
      createdAt: testArtifact.created_at,
      metadata: {
        scrapeAgentId: testArtifact.id,
        originalRawData: testArtifact.raw_data
      }
    };
    
    logger.info('✅ GGAI payload format test:', JSON.stringify(ggaiPayload, null, 2));
    
    // Test Terratone payload formatting
    const terratonePayload = {
      id: `scrapeagent_${testArtifact.id}`,
      title: `${testArtifact.source} post by ${testArtifact.author}`,
      content: testArtifact.content,
      author: testArtifact.author,
      source: testArtifact.source,
      posted_at: testArtifact.posted_at,
      relevance_score: testArtifact.relevance_score,
      tags: ['scrapeagent', testArtifact.source],
      metadata: {
        scrapeAgentId: testArtifact.id,
        sourceId: testArtifact.source_id
      }
    };
    
    logger.info('✅ Terratone payload format test:', JSON.stringify(terratonePayload, null, 2));
    
    logger.info('🎉 Integration test completed successfully!');
    
  } catch (error) {
    logger.error('❌ Integration test failed:', error);
    throw error;
  } finally {
    await service.close();
  }
}

// CLI usage
if (require.main === module) {
  testGGAIIntegration().catch(error => {
    logger.error('Test script failed:', error);
    process.exit(1);
  });
}

module.exports = testGGAIIntegration; 