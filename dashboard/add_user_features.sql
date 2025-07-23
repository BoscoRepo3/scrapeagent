-- Add user interaction features to artifacts table
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS is_saved BOOLEAN DEFAULT FALSE;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN DEFAULT FALSE;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS read_at TIMESTAMP NULL;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS saved_at TIMESTAMP NULL;
ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS favorited_at TIMESTAMP NULL;

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_artifacts_is_read ON artifacts(is_read);
CREATE INDEX IF NOT EXISTS idx_artifacts_is_saved ON artifacts(is_saved);
CREATE INDEX IF NOT EXISTS idx_artifacts_is_favorite ON artifacts(is_favorite);

-- Update existing records to have default values
UPDATE artifacts SET is_read = FALSE WHERE is_read IS NULL;
UPDATE artifacts SET is_saved = FALSE WHERE is_saved IS NULL;
UPDATE artifacts SET is_favorite = FALSE WHERE is_favorite IS NULL; 