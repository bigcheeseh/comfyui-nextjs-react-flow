/**
 * Asset Types
 * 
 * Shared type definitions for the asset entity used across
 * API routes, services, and the frontend UI.
 */

/** Possible statuses for an asset during its lifecycle */
export type AssetStatus = "pending" | "processing" | "completed" | "failed";

/** Database row shape for the `assets` table in Supabase */
export interface Asset {
  id: string;
  user_id: string;
  prompt: string;
  status: AssetStatus;
  progress: number;         // 0–100
  s3_key: string | null;    // null until the asset is ready
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

/** Shape returned by the status endpoint */
export interface AssetStatusResponse {
  status: AssetStatus;
  progress: number;
  s3_key: string | null;
}

/** Shape returned by the generate endpoint */
export interface GenerateImageResponse {
  asset_id: string;
}

/** Payload sent by the client to kick off generation */
export interface GenerateImageRequest {
  prompt: string;
}
