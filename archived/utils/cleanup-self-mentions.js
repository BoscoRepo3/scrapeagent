const db = require("../src/db");
const logger = require("../src/logger");

/**
 * 清理自我提及的关联关系
 */
async function cleanupSelfMentions() {
  try {
    logger.info("🧹 开始清理自我提及的关联关系...");

    // 查找可能的自我提及关系
    const findSelfMentionsQuery = `
      SELECT 
        pr.id,
        pr.mentioned_user,
        pr.link_text,
        a.author,
        a.id as post_id
      FROM post_relationships pr
      JOIN artifacts a ON pr.source_post_id = a.id
      WHERE pr.relationship_type = 'mentioned'
      ORDER BY pr.id
    `;

    const result = await db.pool.query(findSelfMentionsQuery);
    const relationships = result.rows;

    logger.info(`📊 找到 ${relationships.length} 个mentioned关系，开始检查自我提及...`);

    let deletedCount = 0;
    const selfMentions = [];

    for (const rel of relationships) {
      if (isSelfMention(rel.mentioned_user, rel.author, rel.link_text)) {
        selfMentions.push(rel.id);
        logger.info(`🗑️ 发现自我提及: ${rel.author} -> ${rel.mentioned_user}`);
      }
    }

    if (selfMentions.length > 0) {
      logger.info(`📝 准备删除 ${selfMentions.length} 个自我提及关系...`);

      // 批量删除自我提及关系
      const deleteQuery = `
        DELETE FROM post_relationships 
        WHERE id = ANY($1)
      `;

      const deleteResult = await db.pool.query(deleteQuery, [selfMentions]);
      deletedCount = deleteResult.rowCount;

      logger.info(`✅ 成功删除 ${deletedCount} 个自我提及关系`);
    } else {
      logger.info("✅ 没有发现自我提及关系");
    }

    // 显示清理后的统计
    const statsQuery = `
      SELECT 
        COUNT(*) as total_relationships,
        COUNT(DISTINCT source_post_id) as posts_with_relationships
      FROM post_relationships
      WHERE relationship_type = 'mentioned'
    `;

    const statsResult = await db.pool.query(statsQuery);
    const stats = statsResult.rows[0];

    logger.info("📊 清理后统计:");
    logger.info(`  - 总关联关系: ${stats.total_relationships}`);
    logger.info(`  - 有关联关系的帖子: ${stats.posts_with_relationships}`);

  } catch (error) {
    logger.error("❌ 清理自我提及失败:", error);
  } finally {
    await db.pool.end();
  }
}

/**
 * 检查是否是自我提及
 */
function isSelfMention(username, postAuthor, linkText) {
  if (!username || !postAuthor) return false;

  // 规范化作者名称用于比较
  const normalizedAuthor = postAuthor.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normalizedUsername = username.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normalizedLinkText = linkText?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';

  // 检查用户名是否包含作者名称的主要部分
  const authorParts = normalizedAuthor.split(/\s+/).filter(part => part.length > 2);
  
  for (const part of authorParts) {
    if (normalizedUsername.includes(part) || normalizedLinkText.includes(part)) {
      return true;
    }
  }

  // 检查是否是常见的自我提及模式
  if (normalizedLinkText.includes(normalizedAuthor) || 
      normalizedAuthor.includes(normalizedLinkText.replace(/\s+/g, ''))) {
    return true;
  }

  // 特殊情况：Madison Mils -> madison-mills-46509297
  if (normalizedAuthor.includes('madison') && normalizedAuthor.includes('mil') &&
      normalizedUsername.includes('madison') && normalizedUsername.includes('mill')) {
    return true;
  }

  return false;
}

if (require.main === module) {
  cleanupSelfMentions().catch((err) => {
    logger.error("脚本执行失败:", err);
    process.exit(1);
  });
}

module.exports = { cleanupSelfMentions }; 