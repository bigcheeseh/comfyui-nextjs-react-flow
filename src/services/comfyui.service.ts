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
 *  3. Resolves with a mock S3 key once "generation" is done.
 */
import { createClient, SupabaseClient } from "@supabase/supabase-js";

/** Internal helper – get an admin-level Supabase client (service role) */
function getAdminClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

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
  const supabase = getAdminClient();

  // Simulate several progress steps over ~5 seconds
  const steps = [10, 30, 50, 70, 90, 100];

  for (const progress of steps) {
    // Simulate processing time between each step
    await sleep(800);

    const isComplete = progress === 100;

    // Build the mock S3 key when generation is "complete"
    const s3Key = isComplete
      ? `private/${assetId}/generated-image.png`
      : null;

    await supabase
      .from("assets")
      .update({
        status: isComplete ? "completed" : "processing",
        progress,
        s3_key: s3Key,
        updated_at: new Date().toISOString(),
      })
      .eq("id", assetId);
  }

  console.log(
    `[ComfyUI Mock] Generation complete for asset ${assetId} | prompt: "${prompt}"`
  );
}

/** Promise-based sleep utility */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
