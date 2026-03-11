/**
 * Supabase Storage Service
 *
 * Replaces AWS S3 with Supabase Storage (which uses S3 under the hood,
 * but is fully managed by Supabase with built-in RLS support).
 *
 * Provides:
 *  1. getSignedUrlForAsset() – Generate a temporary URL for private assets
 *  2. getPublicUrl()         – Get a permanent public URL for public assets
 *  3. togglePublicStatus()   – Move files between private/ and public/ paths
 *  4. uploadAsset()          – Upload a file to the storage bucket
 *  5. ensureStorageBucket()  – Auto-create the storage bucket if it doesn't exist
 *
 * Architecture:
 *  - Single bucket: "assets"
 *  - Path structure: private/{userId}/{assetId}/image.png
 *                    public/{userId}/{assetId}/image.png
 *  - Private files → accessed via signed URLs (time-limited)
 *  - Public files  → accessed via permanent public URLs
 */
import { createAdminSupabaseClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The single Supabase Storage bucket for all assets */
const BUCKET_NAME = "assets";

// ---------------------------------------------------------------------------
// Bucket Initialization (auto-create on first use)
// ---------------------------------------------------------------------------

let bucketInitialized = false;

/**
 * Ensures the "assets" storage bucket exists in Supabase.
 * Creates it if missing. Safe to call multiple times (cached).
 */
export async function ensureStorageBucket(): Promise<void> {
  if (bucketInitialized) return;

  const supabase = createAdminSupabaseClient();

  // Check if bucket exists
  const { data: buckets } = await supabase.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BUCKET_NAME);

  if (!exists) {
    console.log(`[storage] Creating "${BUCKET_NAME}" bucket...`);
    const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
      // Public bucket = files in "public/" prefix are accessible without auth
      // Private files still require signed URLs
      public: true,
      // Max file size: 50MB (images and videos)
      fileSizeLimit: 50 * 1024 * 1024,
      allowedMimeTypes: [
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "video/mp4",
        "video/webm",
      ],
    });

    if (error) {
      console.error("[storage] Failed to create bucket:", error);
      throw error;
    }
    console.log(`[storage] ✓ Bucket "${BUCKET_NAME}" created`);
  } else {
    console.log(`[storage] ✓ Bucket "${BUCKET_NAME}" already exists`);
  }

  bucketInitialized = true;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a time-limited signed URL for a private asset.
 *
 * Used when the asset is in the `private/` prefix — the URL
 * expires after the specified duration, preventing permanent access.
 *
 * @param storagePath – The full storage path (e.g. `private/{userId}/{assetId}/image.png`)
 * @param expiresIn   – Seconds until the URL expires (default 3600 = 1 hour)
 * @returns A signed URL string
 */
export async function getSignedUrlForAsset(
  storagePath: string,
  expiresIn: number = 3600
): Promise<string> {
  const supabase = createAdminSupabaseClient();

  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, expiresIn);

  if (error || !data?.signedUrl) {
    throw new Error(`Failed to generate signed URL: ${error?.message}`);
  }

  return data.signedUrl;
}

/**
 * Get a permanent public URL for a public asset.
 *
 * Only works for files in the `public/` prefix of the bucket.
 * These URLs never expire and are cacheable by CDNs.
 *
 * @param storagePath – The full storage path (e.g. `public/{userId}/{assetId}/image.png`)
 * @returns A permanent public URL string
 */
export function getPublicUrl(storagePath: string): string {
  const supabase = createAdminSupabaseClient();

  const { data } = supabase.storage
    .from(BUCKET_NAME)
    .getPublicUrl(storagePath);

  return data.publicUrl;
}

/**
 * Upload a file (or buffer) to Supabase Storage.
 *
 * @param storagePath – Destination path (e.g. `private/{userId}/{assetId}/image.png`)
 * @param file        – The file data (Blob, Buffer, or File)
 * @param contentType – MIME type of the file
 */
export async function uploadAsset(
  storagePath: string,
  file: Blob | Buffer,
  contentType: string = "image/png"
): Promise<void> {
  const supabase = createAdminSupabaseClient();

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storagePath, file, {
      contentType,
      upsert: true, // Overwrite if exists
    });

  if (error) {
    throw new Error(`Failed to upload asset: ${error.message}`);
  }
}

/**
 * Toggle the public/private status of an asset.
 *
 * Moves the file between `private/` and `public/` prefixes
 * in Supabase Storage, and updates the Supabase database record.
 *
 * Flow:
 *  1. Fetch current asset record from DB
 *  2. Determine new path (swap private↔public prefix)
 *  3. Move the file in Supabase Storage
 *  4. Update the DB record with new path and is_public flag
 *
 * @param assetId – The UUID of the asset in the database
 */
export async function togglePublicStatus(assetId: string): Promise<void> {
  const supabase = createAdminSupabaseClient();

  // 1. Fetch current asset record
  const { data: asset, error } = await supabase
    .from("assets")
    .select("s3_key, is_public")
    .eq("id", assetId)
    .single();

  if (error || !asset?.s3_key) {
    throw new Error(`Asset not found or missing storage path: ${assetId}`);
  }

  const currentPath: string = asset.s3_key;
  const isCurrentlyPublic: boolean = asset.is_public;

  // 2. Determine the new path by swapping the prefix
  let newPath: string;
  if (isCurrentlyPublic) {
    // public/ → private/
    newPath = currentPath.replace(/^public\//, "private/");
  } else {
    // private/ → public/
    newPath = currentPath.replace(/^private\//, "public/");
  }

  // 3. Move the file in Supabase Storage
  //    (Supabase Storage has a built-in `move` method — no copy+delete needed!)
  const { error: moveError } = await supabase.storage
    .from(BUCKET_NAME)
    .move(currentPath, newPath);

  if (moveError) {
    throw new Error(`Failed to move asset in storage: ${moveError.message}`);
  }

  // 4. Update the Supabase database record
  await supabase
    .from("assets")
    .update({
      s3_key: newPath,
      is_public: !isCurrentlyPublic,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assetId);
}

/**
 * Delete an asset file from Supabase Storage.
 *
 * @param storagePath – The full storage path to delete
 */
export async function deleteAsset(storagePath: string): Promise<void> {
  const supabase = createAdminSupabaseClient();

  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .remove([storagePath]);

  if (error) {
    throw new Error(`Failed to delete asset: ${error.message}`);
  }
}
