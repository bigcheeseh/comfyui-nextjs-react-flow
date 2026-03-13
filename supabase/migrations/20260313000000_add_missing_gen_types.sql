-- Add new generation types to the existing enum
ALTER TYPE generation_type ADD VALUE IF NOT EXISTS 'edit-image';
ALTER TYPE generation_type ADD VALUE IF NOT EXISTS 'text-to-video';
