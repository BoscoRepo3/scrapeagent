-- Fix RLS policies to allow scraper access
-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Users can view own artifacts" ON public.artifacts;
DROP POLICY IF EXISTS "Users can insert own artifacts" ON public.artifacts;
DROP POLICY IF EXISTS "Users can update own artifacts" ON public.artifacts;
DROP POLICY IF EXISTS "Users can delete own artifacts" ON public.artifacts;

-- Create more permissive policies for scraper access
-- Allow anonymous access for scraper operations
CREATE POLICY "Allow anonymous read access" ON public.artifacts
    FOR SELECT TO anon, authenticated
    USING (true);

CREATE POLICY "Allow anonymous insert access" ON public.artifacts
    FOR INSERT TO anon, authenticated
    WITH CHECK (true);

CREATE POLICY "Allow anonymous update access" ON public.artifacts
    FOR UPDATE TO anon, authenticated
    USING (true);

-- Still restrict delete to authenticated users only
CREATE POLICY "Allow authenticated delete access" ON public.artifacts
    FOR DELETE TO authenticated
    USING (true);

-- user_id is already nullable in the original schema
-- No need to modify existing records 