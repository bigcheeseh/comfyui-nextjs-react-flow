-- ============================================================
-- Assets Table + Row-Level Security for Multi-Tenant System
--
-- Each user can only see/modify their own assets.
-- Public assets (is_public = true) are readable by everyone.
-- Supabase stores only the S3 link (s3_key), not the file.
-- ============================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- Create the asset_type enum for image vs video
CREATE TYPE asset_type AS ENUM ('image', 'video');

-- Create the asset_status enum
CREATE TYPE asset_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- Main assets table
CREATE TABLE IF NOT EXISTS assets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  prompt      TEXT NOT NULL,
  type        asset_type NOT NULL DEFAULT 'image',
  status      asset_status NOT NULL DEFAULT 'pending',
  progress    INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  s3_key      TEXT,               -- S3 object key (e.g. "private/<user_id>/<asset_id>/image.png")
  is_public   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast user-scoped queries
CREATE INDEX idx_assets_user_id ON assets(user_id);

-- Index for fetching all public assets
CREATE INDEX idx_assets_public ON assets(is_public) WHERE is_public = true;

-- Index for status polling
CREATE INDEX idx_assets_status ON assets(id, status);

-- ============================================================
-- Row-Level Security (RLS) Policies
-- ============================================================

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;

-- Policy 1: Users can SELECT their own assets
CREATE POLICY "Users can view own assets"
  ON assets FOR SELECT
  USING (auth.uid() = user_id);

-- Policy 2: Anyone can SELECT public assets (for the public gallery)
CREATE POLICY "Anyone can view public assets"
  ON assets FOR SELECT
  USING (is_public = true);

-- Policy 3: Users can INSERT their own assets
CREATE POLICY "Users can create own assets"
  ON assets FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Policy 4: Users can UPDATE their own assets (e.g. toggle public/private)
CREATE POLICY "Users can update own assets"
  ON assets FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Policy 5: Users can DELETE their own assets
CREATE POLICY "Users can delete own assets"
  ON assets FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================================
-- Updated_at trigger (auto-update on row change)
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON assets
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Supabase Storage RLS Policies (for the "assets" bucket)
--
-- These policies control WHO can access files in Storage.
-- Without these, even with signed URLs, unauthorized users
-- could potentially craft requests to access other users' files.
--
-- Storage uses the `storage.objects` table internally.
-- The `name` column holds the file path (e.g. "private/abc/image.png").
-- ============================================================

-- Path structure: {visibility}/{user_id}/{asset_id}/filename.png
-- Example:        private/550e8400-e29b-.../abc123/generated-image.png
--                    [1]       [2]          [3]         (file)
--
-- storage.foldername(name) returns the folder segments as an array.
-- [1] = "private" or "public"
-- [2] = user_id (UUID)

-- Policy 1: Users can upload to their own private folder only
CREATE POLICY "Users can upload own assets"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'assets'
    AND (storage.foldername(name))[1] = 'private'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );

-- Policy 2: Users can view their own private files only
CREATE POLICY "Users can view own private files"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'assets'
    AND (storage.foldername(name))[1] = 'private'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );

-- Policy 3: Anyone can view files in the public/ folder (no auth needed)
CREATE POLICY "Anyone can view public files"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'assets'
    AND (storage.foldername(name))[1] = 'public'
  );

-- Policy 4: Users can update/move their own files only
CREATE POLICY "Users can update own files"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'assets'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );

-- Policy 5: Users can delete their own files only
CREATE POLICY "Users can delete own files"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'assets'
    AND auth.uid()::text = (storage.foldername(name))[2]
  );
