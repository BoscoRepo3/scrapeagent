-- Create user if not exists (PostgreSQL 13 compatible)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'scrapeagent') THEN
        CREATE USER scrapeagent WITH PASSWORD 'scrapeagent123';
    END IF;
END
$$;

-- Grant necessary permissions
ALTER USER scrapeagent WITH SUPERUSER;
GRANT ALL PRIVILEGES ON DATABASE scrapeagent_db TO scrapeagent;

-- Create necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create artifacts table   
CREATE TABLE IF NOT EXISTS artifacts (
    id SERIAL PRIMARY KEY,
    source VARCHAR(50) NOT NULL,  -- linkedin, rss, mls, etc.
    source_id VARCHAR(255) NOT NULL,  -- unique identifier in source data
    author VARCHAR(255),  -- author/publisher
    content TEXT,  -- content text
    posted_at TIMESTAMP,  -- posted time
    raw_data JSONB,  -- raw data
    status VARCHAR(20) DEFAULT 'pending',  -- pending, approved, rejected
    relevance_score FLOAT DEFAULT 0,  -- relevance score
    created_at TIMESTAMP DEFAULT NOW(),  -- created time
    updated_at TIMESTAMP DEFAULT NOW(),  -- updated time
    UNIQUE(source, source_id)  -- ensure each source entry is stored only once
);

-- Create geotags table
CREATE TABLE IF NOT EXISTS geotags (
    id SERIAL PRIMARY KEY,
    artifact_id INTEGER REFERENCES artifacts(id),
    latitude FLOAT,
    longitude FLOAT,
    place_name VARCHAR(255),
    address TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(artifact_id)
);

    -- Create reviews table
CREATE TABLE IF NOT EXISTS reviews (
    id SERIAL PRIMARY KEY,
    artifact_id INTEGER REFERENCES artifacts(id),
    reviewer VARCHAR(100),
    status VARCHAR(20),  -- approved, rejected
    comments TEXT,
    reviewed_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(artifact_id, reviewer)
);

 -- Create promotion_log table
CREATE TABLE IF NOT EXISTS promotion_log (
    id SERIAL PRIMARY KEY,
    artifact_id INTEGER REFERENCES artifacts(id),
    target VARCHAR(50),  -- e.g. "gg_ai"    or "terratone"
    status VARCHAR(20),  -- success, failed
    attempts INTEGER DEFAULT 0,
    last_attempt TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(artifact_id, target)
);

-- Grant permissions on all tables
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO scrapeagent;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO scrapeagent;

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_artifacts_source ON artifacts(source);
CREATE INDEX IF NOT EXISTS idx_artifacts_status ON artifacts(status);
CREATE INDEX IF NOT EXISTS idx_artifacts_posted_at ON artifacts(posted_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_relevance ON artifacts(relevance_score);

-- Create trigger to update updated_at
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_artifacts_timestamp
BEFORE UPDATE ON artifacts
FOR EACH ROW
EXECUTE PROCEDURE update_timestamp(); 