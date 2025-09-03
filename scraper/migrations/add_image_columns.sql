-- Add image columns to artifacts table
ALTER TABLE artifacts 
ADD COLUMN IF NOT EXISTS images JSONB,
ADD COLUMN IF NOT EXISTS primary_image_url TEXT;

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_artifacts_primary_image ON artifacts(primary_image_url);
CREATE INDEX IF NOT EXISTS idx_artifacts_images ON artifacts USING GIN (images);

-- Add comments to document the new columns
COMMENT ON COLUMN artifacts.images IS 'JSON array of extracted images from RSS feeds with metadata';
COMMENT ON COLUMN artifacts.primary_image_url IS 'URL of the primary/featured image for display';