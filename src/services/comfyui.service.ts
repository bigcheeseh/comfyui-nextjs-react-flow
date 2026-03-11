/**
 * ComfyUI Service (Mock)
 *
 * Simulates sending a prompt to the ComfyUI image generation
 * backend. In production this would make an HTTP request to
 * the actual ComfyUI API, queue the job, and return a job ID.
 *
 * For now, the mock function:
 *  1. Accepts an assetId and prompt.
 *  2. Simulates progress updates by writing to the Supabase
 *     `assets` table at intervals.
 *  3. Uploads a mock image to Supabase Storage once "generation" is done.
 *  4. Resolves with a storage path once complete.
 */
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { uploadAsset, ensureStorageBucket } from "@/services/storage.service";

/**
 * Simulates a ComfyUI image generation request.
 *
 * @param assetId  – The UUID of the asset record in Supabase.
 * @param prompt   – The user-supplied text prompt.
 *
 * This runs asynchronously in the background (fire-and-forget
 * from the route handler's perspective). Progress is written
 * directly to the database so the client can poll for updates.
 */
export async function mockComfyUIGenerate(
  assetId: string,
  prompt: string
): Promise<void> {
  const supabase = createAdminSupabaseClient();

  // Ensure the storage bucket exists before uploading
  await ensureStorageBucket();

  // Simulate several progress steps over ~5 seconds
  const steps = [10, 30, 50, 70, 90, 100];

  for (const progress of steps) {
    // Simulate processing time between each step
    await sleep(800);

    const isComplete = progress === 100;

    if (isComplete) {
      // Generate a mock image (1x1 PNG placeholder)
      // In production, ComfyUI would return the actual generated image
      const mockImageBuffer = createMockPngBuffer();

      // Get the user_id for proper path structure
      // Path: private/{userId}/{assetId}/generated-image.png
      const { data: assetRecord } = await supabase
        .from("assets")
        .select("user_id")
        .eq("id", assetId)
        .single();

      const userId = assetRecord?.user_id ?? "unknown";
      const storagePath = `private/${userId}/${assetId}/generated-image.png`;

      // Upload to Supabase Storage
      await uploadAsset(storagePath, mockImageBuffer, "image/png");

      // Update DB with completed status and storage path
      await supabase
        .from("assets")
        .update({
          status: "completed",
          progress: 100,
          s3_key: storagePath,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assetId);
    } else {
      // Update progress in DB
      await supabase
        .from("assets")
        .update({
          status: "processing",
          progress,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assetId);
    }
  }

  console.log(
    `[ComfyUI Mock] Generation complete for asset ${assetId} | prompt: "${prompt}"`
  );
}

/**
 * Creates a minimal valid PNG buffer (1x1 transparent pixel).
 * In production, this would be the actual image from ComfyUI.
 */
function createMockPngBuffer(): Buffer {
  // Minimal 1x1 transparent PNG (67 bytes)
  const pngBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  );
  return pngBytes;
}

/** Promise-based sleep utility */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
