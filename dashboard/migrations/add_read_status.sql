-- Migration: Add read and saved status columns to artifacts table
-- Date: 2024-01-XX
-- Description: Add is_read, read_at, is_saved, saved_at columns for dashboard tracking

-- Add is_read column (default false for existing records)
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false;

-- Add read_at column (null for unread records)  
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS read_at TIMESTAMP NULL;

-- Add is_saved column (default false for existing records)
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS is_saved BOOLEAN DEFAULT false;

-- Add saved_at column (null for unsaved records)  
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS saved_at TIMESTAMP NULL;

-- Add is_favorite column (default false for existing records)
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN DEFAULT false;

-- Add favorited_at column (null for unfavorited records)  
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS favorited_at TIMESTAMP NULL;

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_artifacts_is_read ON artifacts(is_read);
CREATE INDEX IF NOT EXISTS idx_artifacts_read_at ON artifacts(read_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_is_saved ON artifacts(is_saved);
CREATE INDEX IF NOT EXISTS idx_artifacts_saved_at ON artifacts(saved_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_is_favorite ON artifacts(is_favorite);
CREATE INDEX IF NOT EXISTS idx_artifacts_favorited_at ON artifacts(favorited_at);

-- Update existing records to set appropriate defaults
-- All existing records will be marked as unread, unsaved, and unfavorited
UPDATE artifacts 
SET is_read = false, read_at = NULL, is_saved = false, saved_at = NULL, is_favorite = false, favorited_at = NULL 
WHERE is_read IS NULL OR is_saved IS NULL OR is_favorite IS NULL;

COMMENT ON COLUMN artifacts.is_read IS 'Whether this artifact has been read in the dashboard';
COMMENT ON COLUMN artifacts.read_at IS 'Timestamp when this artifact was marked as read';
COMMENT ON COLUMN artifacts.is_saved IS 'Whether this artifact has been saved/bookmarked';
COMMENT ON COLUMN artifacts.saved_at IS 'Timestamp when this artifact was saved/bookmarked';
COMMENT ON COLUMN artifacts.is_favorite IS 'Whether this artifact has been marked as favorite';
COMMENT ON COLUMN artifacts.favorited_at IS 'Timestamp when this artifact was marked as favorite'; 