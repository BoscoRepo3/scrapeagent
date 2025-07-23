-- Create artifacts table for storing scraped content
CREATE TABLE IF NOT EXISTS public.artifacts (
    id SERIAL PRIMARY KEY,
    source VARCHAR(50) NOT NULL,
    source_id VARCHAR(255),
    author VARCHAR(255),
    content TEXT,
    posted_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) DEFAULT 'pending',
    relevance_score DECIMAL(3,2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    raw_data JSONB,
    is_read BOOLEAN DEFAULT FALSE,
    is_saved BOOLEAN DEFAULT FALSE,
    is_favorite BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMP WITH TIME ZONE,
    saved_at TIMESTAMP WITH TIME ZONE,
    favorited_at TIMESTAMP WITH TIME ZONE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_artifacts_source ON public.artifacts(source);
CREATE INDEX IF NOT EXISTS idx_artifacts_status ON public.artifacts(status);
CREATE INDEX IF NOT EXISTS idx_artifacts_posted_at ON public.artifacts(posted_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_relevance_score ON public.artifacts(relevance_score);
CREATE INDEX IF NOT EXISTS idx_artifacts_user_id ON public.artifacts(user_id);
CREATE INDEX IF NOT EXISTS idx_artifacts_created_at ON public.artifacts(created_at);

-- Create unique constraint to prevent duplicates
CREATE UNIQUE INDEX IF NOT EXISTS idx_artifacts_unique_source_id 
ON public.artifacts(source, source_id) 
WHERE source_id IS NOT NULL;

-- Enable Row Level Security (RLS)
ALTER TABLE public.artifacts ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Users can only see their own artifacts
CREATE POLICY "Users can view own artifacts" ON public.artifacts
    FOR SELECT USING (auth.uid() = user_id);

-- Users can insert their own artifacts
CREATE POLICY "Users can insert own artifacts" ON public.artifacts
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can update their own artifacts
CREATE POLICY "Users can update own artifacts" ON public.artifacts
    FOR UPDATE USING (auth.uid() = user_id);

-- Users can delete their own artifacts
CREATE POLICY "Users can delete own artifacts" ON public.artifacts
    FOR DELETE USING (auth.uid() = user_id);

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER handle_artifacts_updated_at
    BEFORE UPDATE ON public.artifacts
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at(); 