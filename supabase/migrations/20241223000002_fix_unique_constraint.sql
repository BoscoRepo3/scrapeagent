-- Fix unique constraint to match ON CONFLICT statement
-- Drop the conditional unique index
DROP INDEX IF EXISTS public.idx_artifacts_unique_source_id;

-- Create a simple unique constraint that works with ON CONFLICT (source, source_id)
-- Note: PostgreSQL treats NULL values as distinct, so multiple (source, NULL) records are allowed
ALTER TABLE public.artifacts 
ADD CONSTRAINT artifacts_source_source_id_unique 
UNIQUE (source, source_id);

-- This will work with the existing ON CONFLICT (source, source_id) statement in scraper code 