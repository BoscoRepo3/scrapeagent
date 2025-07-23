const db = require("../src/db");
const logger = require("../src/logger");

async function viewRelationships() {
  try {
    logger.info("📊 查看LinkedIn帖子关联关系...");

    // 1. 总体统计
    const statsQuery = `
      SELECT 
        COUNT(DISTINCT a.id) as total_posts,
        COUNT(pr.id) as total_relationships,
        COUNT(DISTINCT pr.source_post_id) as posts_with_relationships
      FROM artifacts a 
      LEFT JOIN post_relationships pr ON a.id = pr.source_post_id
      WHERE a.source = 'linkedin'
    `;

    const statsResult = await db.pool.query(statsQuery);
    const stats = statsResult.rows[0];
    
    console.log("\n=== 📊 LinkedIn数据统计 ===");
    console.log(`总帖子数: ${stats.total_posts}`);
    console.log(`总关联关系: ${stats.total_relationships}`);
    console.log(`有关联关系的帖子: ${stats.posts_with_relationships}`);

    // 2. 关联关系类型分布
    const typeQuery = `
      SELECT 
        relationship_type,
        COUNT(*) as count
      FROM post_relationships
      GROUP BY relationship_type
      ORDER BY count DESC
    `;

    const typeResult = await db.pool.query(typeQuery);
    
    console.log("\n=== 🔗 关联关系类型分布 ===");
    typeResult.rows.forEach(row => {
      console.log(`${row.relationship_type}: ${row.count}个`);
    });

    // 3. 详细的关联关系信息
    const detailQuery = `
      SELECT 
        a.id,
        a.author,
        SUBSTRING(a.content, 1, 80) as content_preview,
        pr.relationship_type,
        pr.mentioned_user,
        CASE 
          WHEN pr.link_text IS NOT NULL AND LENGTH(TRIM(pr.link_text)) > 0 
          THEN SUBSTRING(TRIM(pr.link_text), 1, 30)
          ELSE '(无显示文本)'
        END as display_text,
        CASE 
          WHEN pr.context_snippet IS NOT NULL AND LENGTH(TRIM(pr.context_snippet)) > 0 
          THEN SUBSTRING(TRIM(pr.context_snippet), 1, 60)
          ELSE '(无上下文)'
        END as context_preview
      FROM artifacts a 
      JOIN post_relationships pr ON a.id = pr.source_post_id 
      WHERE a.created_at > NOW() - INTERVAL '3 hours'
      ORDER BY a.id DESC, pr.id DESC
      LIMIT 20
    `;

    const detailResult = await db.pool.query(detailQuery);
    
    console.log("\n=== 📝 最近的关联关系详情 ===");
    detailResult.rows.forEach((row, index) => {
      console.log(`\n${index + 1}. 帖子ID: ${row.id}`);
      console.log(`   作者: ${row.author}`);
      console.log(`   内容: ${row.content_preview}...`);
      console.log(`   关系类型: ${row.relationship_type}`);
      if (row.mentioned_user) {
        console.log(`   👤 提到用户: ${row.mentioned_user}`);
      }
      console.log(`   显示文本: ${row.display_text}`);
      console.log(`   上下文: ${row.context_preview}`);
    });

    // 4. 空内容帖子统计
    const emptyQuery = `
      SELECT 
        COUNT(*) as empty_count,
        author,
        COUNT(*) as author_empty_count
      FROM artifacts 
      WHERE (content = '' OR content = '...' OR TRIM(content) = '')
      AND source = 'linkedin'
      GROUP BY author
      ORDER BY author_empty_count DESC
    `;

    const emptyResult = await db.pool.query(emptyQuery);
    
    console.log("\n=== ⚠️ 空内容帖子统计 ===");
    emptyResult.rows.forEach(row => {
      console.log(`${row.author}: ${row.author_empty_count}个空内容帖子`);
    });

    // 5. 时间戳问题检查
    const timeQuery = `
      SELECT 
        id,
        author,
        posted_at,
        created_at,
        EXTRACT(EPOCH FROM (created_at - posted_at)) as time_diff_seconds
      FROM artifacts 
      WHERE created_at > NOW() - INTERVAL '3 hours'
      AND source = 'linkedin'
      ORDER BY time_diff_seconds DESC
      LIMIT 10
    `;

    const timeResult = await db.pool.query(timeQuery);
    
    console.log("\n=== ⏰ 时间戳检查 ===");
    timeResult.rows.forEach(row => {
      const timeDiff = Math.abs(row.time_diff_seconds);
      const status = timeDiff < 60 ? "✅ 正常" : "⚠️ 可能有问题";
      console.log(`ID: ${row.id}, 作者: ${row.author}, 时间差: ${timeDiff.toFixed(1)}秒 ${status}`);
    });

  } catch (error) {
    logger.error("查看关联关系失败:", error);
  } finally {
    await db.pool.end();
  }
}

if (require.main === module) {
  viewRelationships().catch((err) => {
    logger.error("脚本执行失败:", err);
    process.exit(1);
  });
}

module.exports = { viewRelationships }; 