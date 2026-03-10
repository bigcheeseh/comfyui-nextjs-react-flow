/**
 * S3 Service
 *
 * Provides two main capabilities:
 *  1. Generate a pre-signed GET URL so the client can fetch a
 *     private asset directly from S3.
 *  2. Toggle the public/private visibility of an asset by
 *     moving it between the `private/` and `public/` prefixes
 *     in S3 and updating the Supabase record accordingly.
 *
 * Uses the official AWS SDK v3.
 */
import {
  S3Client,
  GetObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// S3 Client Singleton
// ---------------------------------------------------------------------------

const s3 = new S3Client({
  region: process.env.AWS_REGION!,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const BUCKET = process.env.AWS_S3_BUCKET!;

// ---------------------------------------------------------------------------
// Supabase Admin Helper
// ---------------------------------------------------------------------------

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a time-limited pre-signed URL for a private S3 object.
 *
 * @param key       – The full S3 key (e.g. `private/<assetId>/image.png`).
 * @param expiresIn – Seconds until the URL expires (default 3600 = 1 hour).
 * @returns A pre-signed URL string.
 */
export async function getSignedUrlForAsset(
  key: string,
  expiresIn: number = 3600
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });

  const url = await getSignedUrl(s3, command, { expiresIn });
  return url;
}

/**
 * Toggle the public/private status of an asset.
 *
 * If the asset is currently private (`private/…`), it will be
 * copied to `public/…` and vice-versa. After the S3 move the
 * Supabase `assets` record is updated with the new key and
 * `is_public` flag.
 *
 * @param assetId – The UUID of the asset in the database.
 */
export async function togglePublicStatus(assetId: string): Promise<void> {
  const supabase = getAdminClient();

  // 1. Fetch the current asset record
  const { data: asset, error } = await supabase
    .from("assets")
    .select("s3_key, is_public")
    .eq("id", assetId)
    .single();

  if (error || !asset?.s3_key) {
    throw new Error(`Asset not found or missing s3_key: ${assetId}`);
  }

  const currentKey: string = asset.s3_key;
  const isCurrentlyPublic: boolean = asset.is_public;

  // 2. Determine the new key by swapping the prefix
  let newKey: string;
  if (isCurrentlyPublic) {
    // public/ → private/
    newKey = currentKey.replace(/^public\//, "private/");
  } else {
    // private/ → public/
    newKey = currentKey.replace(/^private\//, "public/");
  }

  // 3. Copy the object to the new location in S3
  await s3.send(
    new CopyObjectCommand({
      Bucket: BUCKET,
      CopySource: `${BUCKET}/${currentKey}`,
      Key: newKey,
    })
  );

  // 4. Delete the original object
  await s3.send(
    new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: currentKey,
    })
  );

  // 5. Update the Supabase record
  await supabase
    .from("assets")
    .update({
      s3_key: newKey,
      is_public: !isCurrentlyPublic,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assetId);
}
