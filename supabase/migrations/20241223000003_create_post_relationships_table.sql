-- Post relationships table (simplified version matching dashboard expectations)
CREATE TABLE IF NOT EXISTS public.post_relationships (
    id SERIAL PRIMARY KEY,
    source_post_id INTEGER REFERENCES public.artifacts(id) ON DELETE CASCADE,
    target_post_id INTEGER REFERENCES public.artifacts(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) NOT NULL,  -- 'mentioned', 'linked', 'quoted', 'replied_to'
    mentioned_user VARCHAR(255),             -- username if mentioned
    source_url TEXT,                         -- link url found in source post
    link_text TEXT,                          -- link text
    context_snippet TEXT,                    -- context snippet around link
    confidence_score FLOAT DEFAULT 1.0,     -- relationship accuracy score (0-1)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_post_relationships_source ON public.post_relationships(source_post_id);
CREATE INDEX IF NOT EXISTS idx_post_relationships_target ON public.post_relationships(target_post_id);
CREATE INDEX IF NOT EXISTS idx_post_relationships_type ON public.post_relationships(relationship_type);

-- Enable Row Level Security (but allow all access like artifacts table)
ALTER TABLE public.post_relationships ENABLE ROW LEVEL SECURITY;

-- Create RLS policies similar to artifacts table
CREATE POLICY "Allow anonymous read access" ON public.post_relationships
    FOR SELECT TO anon, authenticated
    USING (true);

CREATE POLICY "Allow anonymous insert access" ON public.post_relationships
    FOR INSERT TO anon, authenticated
    WITH CHECK (true);

CREATE POLICY "Allow anonymous update access" ON public.post_relationships
    FOR UPDATE TO anon, authenticated
    USING (true);

CREATE POLICY "Allow authenticated delete access" ON public.post_relationships
    FOR DELETE TO authenticated
    USING (true); 