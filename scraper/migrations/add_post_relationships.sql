-- LinkedIn post relationships table
-- store relationships between posts

CREATE TABLE IF NOT EXISTS post_relationships (
    id SERIAL PRIMARY KEY,
    source_post_id INTEGER REFERENCES artifacts(id) ON DELETE CASCADE,  -- source post id
    target_post_id INTEGER REFERENCES artifacts(id) ON DELETE CASCADE,  -- target post id
    
    -- relationship type
    relationship_type VARCHAR(50) NOT NULL,  -- 'mentioned', 'linked', 'quoted', 'replied_to'
    
    -- relationship info
    source_url TEXT,                         -- link url found in source post
    source_artifact_id VARCHAR(255),        -- source post artifact source_id
    target_artifact_id VARCHAR(255),        -- target post artifact source_id
    
    -- extraction info
    mentioned_user VARCHAR(255),             -- username if mentioned
    link_text TEXT,                          -- link text
    context_snippet TEXT,                    -- context snippet around link
    
    -- metadata
    discovered_at TIMESTAMP DEFAULT NOW(),   -- time when relationship was discovered
    extraction_method VARCHAR(50),           -- 'css_selector', 'regex', 'manual'
    confidence_score FLOAT DEFAULT 1.0,     -- relationship accuracy score (0-1)
    
    -- status
    status VARCHAR(20) DEFAULT 'pending',    -- 'pending', 'processed', 'failed'
    processing_attempts INTEGER DEFAULT 0,   -- number of processing attempts
    last_attempt_at TIMESTAMP,              -- last processing time
    error_message TEXT,                      -- error message
    
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    
    -- unique constraint: avoid duplicate relationships
    UNIQUE(source_artifact_id, target_artifact_id, relationship_type)
);

-- create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_post_relationships_source ON post_relationships(source_post_id);
CREATE INDEX IF NOT EXISTS idx_post_relationships_target ON post_relationships(target_post_id);
CREATE INDEX IF NOT EXISTS idx_post_relationships_type ON post_relationships(relationship_type);
CREATE INDEX IF NOT EXISTS idx_post_relationships_status ON post_relationships(status);
CREATE INDEX IF NOT EXISTS idx_post_relationships_discovered ON post_relationships(discovered_at);

-- add relationship stats to artifacts table
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS outgoing_links_count INTEGER DEFAULT 0;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS incoming_links_count INTEGER DEFAULT 0;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS relationship_depth INTEGER DEFAULT 0;  -- relationship depth (to avoid infinite recursion)

-- create function to update relationship counts
CREATE OR REPLACE FUNCTION update_relationship_counts()
RETURNS TRIGGER AS $$
BEGIN
    -- update source post's outgoing links count
    UPDATE artifacts 
    SET outgoing_links_count = (
        SELECT COUNT(*) 
        FROM post_relationships 
        WHERE source_post_id = NEW.source_post_id
    )
    WHERE id = NEW.source_post_id;
    
    -- update target post's incoming links count
    UPDATE artifacts 
    SET incoming_links_count = (
        SELECT COUNT(*) 
        FROM post_relationships 
        WHERE target_post_id = NEW.target_post_id
    )
    WHERE id = NEW.target_post_id;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- create trigger to update relationship counts
DROP TRIGGER IF EXISTS trigger_update_relationship_counts ON post_relationships;
CREATE TRIGGER trigger_update_relationship_counts
    AFTER INSERT OR DELETE ON post_relationships
    FOR EACH ROW
    EXECUTE FUNCTION update_relationship_counts();

-- set permissions
GRANT ALL PRIVILEGES ON TABLE post_relationships TO scrapeagent;
GRANT ALL PRIVILEGES ON SEQUENCE post_relationships_id_seq TO scrapeagent; 