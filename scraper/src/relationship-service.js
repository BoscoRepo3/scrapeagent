const db = require('./db');
const logger = require('./logger');

class RelationshipService {
  /**
  * get post network
   */
  async getPostNetwork(postId, maxDepth = 2) {
    try {
      logger.info(`🔍 get post network: ${postId}, max depth: ${maxDepth}`);

      const network = {
        nodes: new Map(),
        edges: []
      };

      await this.buildNetworkRecursive(postId, network, 0, maxDepth);

      return {
        nodes: Array.from(network.nodes.values()),
        edges: network.edges,
        stats: {
          totalNodes: network.nodes.size,
          totalEdges: network.edges.length,
          maxDepth: Math.max(...Array.from(network.nodes.values()).map(n => n.depth))
        }
      };

    } catch (error) {
      logger.error('get post network failed:', error);
      throw error;
    }
  }

  /**
   *  recursive build network
   */
  async buildNetworkRecursive(postId, network, currentDepth, maxDepth) {
    if (currentDepth > maxDepth || network.nodes.has(postId)) {
      return;
    }

    // get current post info
    const postQuery = `
      SELECT id, source_id, author, content, posted_at, 
             outgoing_links_count, incoming_links_count, relationship_depth
      FROM artifacts 
      WHERE id = $1
    `;
    
    const postResult = await db.pool.query(postQuery, [postId]);
    if (postResult.rows.length === 0) return;

    const post = postResult.rows[0];
    
    // add node
    network.nodes.set(postId, {
      id: postId,
      sourceId: post.source_id,
      author: post.author,
      content: post.content.substring(0, 100) + '...',
      postedAt: post.posted_at,
      outgoingLinks: post.outgoing_links_count || 0,
      incomingLinks: post.incoming_links_count || 0,
      depth: currentDepth,
      relationshipDepth: post.relationship_depth || 0
    });

    // get outgoing links
    const outgoingQuery = `
      SELECT pr.*, a.author as target_author, a.content as target_content
      FROM post_relationships pr
      JOIN artifacts a ON pr.target_post_id = a.id
      WHERE pr.source_post_id = $1
    `;
    
    const outgoingResult = await db.pool.query(outgoingQuery, [postId]);
    
    for (const relation of outgoingResult.rows) {
      // add edge
      network.edges.push({
        source: postId,
        target: relation.target_post_id,
        type: relation.relationship_type,
        url: relation.source_url,
        text: relation.link_text,
        context: relation.context_snippet,
        confidence: relation.confidence_score,
        mentionedUser: relation.mentioned_user
      });

      // recursively process target node
      await this.buildNetworkRecursive(
        relation.target_post_id, 
        network, 
        currentDepth + 1, 
        maxDepth
      );
    }

    // get incoming links
    const incomingQuery = `
      SELECT pr.*, a.author as source_author, a.content as source_content
      FROM post_relationships pr
      JOIN artifacts a ON pr.source_post_id = a.id
      WHERE pr.target_post_id = $1
    `;
    
    const incomingResult = await db.pool.query(incomingQuery, [postId]);
    
    for (const relation of incomingResult.rows) {
      // add reverse edge if not exists
      const existingEdge = network.edges.find(
        e => e.source === relation.source_post_id && e.target === postId
      );
      
      if (!existingEdge) {
        network.edges.push({
          source: relation.source_post_id,
          target: postId,
          type: relation.relationship_type,
          url: relation.source_url,
          text: relation.link_text,
          context: relation.context_snippet,
          confidence: relation.confidence_score,
          mentionedUser: relation.mentioned_user
        });
      }

      // recursively process source node
      await this.buildNetworkRecursive(
        relation.source_post_id, 
        network, 
        currentDepth + 1, 
        maxDepth
      );
    }
  }

  /**
   * get most influential posts (based on relationship count)
   */
  async getInfluentialPosts(limit = 10) {
    const query = `
      SELECT 
        a.id,
        a.source_id,
        a.author,
        a.content,
        a.posted_at,
        a.outgoing_links_count,
        a.incoming_links_count,
        (a.outgoing_links_count + a.incoming_links_count * 2) as influence_score
      FROM artifacts a
      WHERE (a.outgoing_links_count > 0 OR a.incoming_links_count > 0)
      ORDER BY influence_score DESC, a.posted_at DESC
      LIMIT $1
    `;

    try {
      const result = await db.pool.query(query, [limit]);
      return result.rows.map(row => ({
        id: row.id,
        sourceId: row.source_id,
        author: row.author,
        content: row.content.substring(0, 200) + '...',
        postedAt: row.posted_at,
        outgoingLinks: row.outgoing_links_count,
        incomingLinks: row.incoming_links_count,
        influenceScore: row.influence_score
      }));
    } catch (error) {
      logger.error('get influential posts failed:', error);
      return [];
    }
  }

  /**
   * get relationship stats
   */
  async getRelationshipStats() {
    const statsQuery = `
      SELECT 
        COUNT(*) as total_relationships,
        COUNT(DISTINCT source_post_id) as posts_with_outgoing,
        COUNT(DISTINCT target_post_id) as posts_with_incoming,
        relationship_type,
        COUNT(*) as type_count
      FROM post_relationships
      GROUP BY relationship_type
    `;

    const depthQuery = `
      SELECT 
        relationship_depth,
        COUNT(*) as post_count
      FROM artifacts
      WHERE relationship_depth > 0
      GROUP BY relationship_depth
      ORDER BY relationship_depth
    `;

    try {
      const [statsResult, depthResult] = await Promise.all([
        db.pool.query(statsQuery),
        db.pool.query(depthQuery)
      ]);

      return {
        totalRelationships: statsResult.rows.reduce((sum, row) => sum + parseInt(row.type_count), 0),
        relationshipTypes: statsResult.rows.map(row => ({
          type: row.relationship_type,
          count: parseInt(row.type_count)
        })),
        depthDistribution: depthResult.rows.map(row => ({
          depth: row.relationship_depth,
          count: parseInt(row.post_count)
        }))
      };
    } catch (error) {
      logger.error('get relationship stats failed:', error);
      return {
        totalRelationships: 0,
        relationshipTypes: [],
        depthDistribution: []
      };
    }
  }

  /**
  * find similar posts (based on common relationships)
   */
  async findSimilarPosts(postId, limit = 5) {
    const query = `
      WITH post_connections AS (
        -- get all relationships of target post
        SELECT DISTINCT 
          CASE 
            WHEN source_post_id = $1 THEN target_post_id
            ELSE source_post_id
          END as connected_post_id
        FROM post_relationships
        WHERE source_post_id = $1 OR target_post_id = $1
      ),
      similar_posts AS (
        -- find other posts that also have relationships with these posts
        SELECT 
          CASE 
            WHEN pr.source_post_id IN (SELECT connected_post_id FROM post_connections) 
            THEN pr.target_post_id
            ELSE pr.source_post_id
          END as similar_post_id,
          COUNT(*) as common_connections
        FROM post_relationships pr
        WHERE (pr.source_post_id IN (SELECT connected_post_id FROM post_connections)
           OR pr.target_post_id IN (SELECT connected_post_id FROM post_connections))
          AND pr.source_post_id != $1 
          AND pr.target_post_id != $1
        GROUP BY similar_post_id
        HAVING COUNT(*) > 1
      )
      SELECT DISTINCT
        a.id,
        a.source_id,
        a.author,
        a.content,
        a.posted_at,
        sp.common_connections
      FROM similar_posts sp
      JOIN artifacts a ON sp.similar_post_id = a.id
      ORDER BY sp.common_connections DESC, a.posted_at DESC
      LIMIT $2
    `;

    try {
      const result = await db.pool.query(query, [postId, limit]);
      return result.rows.map(row => ({
        id: row.id,
        sourceId: row.source_id,
        author: row.author,
        content: row.content.substring(0, 150) + '...',
        postedAt: row.posted_at,
        commonConnections: row.common_connections
      }));
    } catch (error) {
      logger.error('find similar posts failed:', error);
      return [];
    }
  }

  /**
   * get user's relationship network
   */
  async getUserNetwork(author, limit = 50) {
    const query = `
      WITH user_posts AS (
        SELECT id FROM artifacts WHERE author = $1
      ),
      user_relationships AS (
        SELECT pr.*, 
               source_a.author as source_author,
               target_a.author as target_author
        FROM post_relationships pr
        JOIN artifacts source_a ON pr.source_post_id = source_a.id
        JOIN artifacts target_a ON pr.target_post_id = target_a.id
        WHERE pr.source_post_id IN (SELECT id FROM user_posts)
           OR pr.target_post_id IN (SELECT id FROM user_posts)
      )
      SELECT 
        relationship_type,
        source_author,
        target_author,
        COUNT(*) as connection_count
      FROM user_relationships
      WHERE source_author != target_author
      GROUP BY relationship_type, source_author, target_author
      ORDER BY connection_count DESC
      LIMIT $2
    `;

    try {
      const result = await db.pool.query(query, [author, limit]);
      return result.rows;
    } catch (error) {
      logger.error('get user network failed:', error);
      return [];
    }
  }
}

module.exports = { RelationshipService }; 