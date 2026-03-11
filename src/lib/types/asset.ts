/**
 * Asset Types
 *
 * Shared type definitions for the asset entity used across
 * API routes, services, and the frontend UI.
 */

/** Asset can be an image or video */
export type AssetType = "image" | "video";

/** Possible statuses for an asset during its lifecycle */
export type AssetStatus = "pending" | "processing" | "completed" | "failed";

/** Database row shape for the `assets` table in Supabase */
export interface Asset {
  id: string;
  user_id: string;
  prompt: string;
  type: AssetType;
  status: AssetStatus;
  progress: number;         // 0–100
  s3_key: string | null;    // S3 object key – null until asset is ready
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

/** Shape returned by the status endpoint */
export interface AssetStatusResponse {
  status: AssetStatus;
  progress: number;
  s3_key: string | null;
  url?: string;
  type?: 'video' | 'image'
}

/** Shape returned by the generate endpoint */
export interface GenerateImageResponse {
  asset_id: string;
}

/** Payload sent by the client to kick off generation */
export interface GenerateImageRequest {
  prompt: string;
}

/** Shape for the gallery card (includes resolved URL for display) */
export interface AssetCard {
  id: string;
  prompt: string;
  type: AssetType;
  status: AssetStatus;
  s3_key: string | null;
  is_public: boolean;
  created_at: string;
  /** Resolved URL for displaying the asset (signed URL or public URL) */
  url: string | null;
}
