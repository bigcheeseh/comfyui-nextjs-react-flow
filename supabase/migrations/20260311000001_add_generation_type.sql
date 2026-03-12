-- Create the generation_type enum
CREATE TYPE generation_type AS ENUM ('text-to-image', 'image-to-video', 'continue-video');

-- Add generation_type column to assets table
ALTER TABLE assets ADD COLUMN generation_type generation_type NOT NULL DEFAULT 'text-to-image';
