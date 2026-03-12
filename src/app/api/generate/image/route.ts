/**
 * POST /api/generate/image
 *
 * Flow:
 *  1. Authenticate the user via Supabase auth.
 *  2. Validate the incoming JSON body with Zod.
 *  3. Insert a new `assets` row with status = "pending".
 *  4. Kick off the (mock) ComfyUI generation in the background.
 *  5. Return the `asset_id` so the client can start polling.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { generateImageSchema } from "@/lib/validators/generate-image";
import { mockComfyUIGenerate } from "@/services/comfyui.service";
import type { GenerateImageResponse } from "@/lib/types/asset";

export async function POST(request: NextRequest) {
  try {
    // ---------------------------------------------------------------
    // 0. Auto-initialize database if needed (no-op after first call)
    // ---------------------------------------------------------------

    // ---------------------------------------------------------------
    // 1. Authenticate
    // ---------------------------------------------------------------
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized – please sign in." },
        { status: 401 }
      );
    }

    // ---------------------------------------------------------------
    // 2. Validate request body
    // ---------------------------------------------------------------
    const body: unknown = await request.json();
    const parsed = generateImageSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { prompt, type, generation_type } = parsed.data;

    // ---------------------------------------------------------------
    // 3. Create a new asset record in Supabase (status: pending)
    // ---------------------------------------------------------------
    const { data: asset, error: insertError } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        prompt,
        type,
        generation_type,
        status: "pending",
        progress: 0,
        s3_key: null,
        is_public: false,
      })
      .select("id")
      .single();

    if (insertError || !asset) {
      console.error("[generate/image] Insert error:", insertError);
      return NextResponse.json(
        { error: "Failed to create asset record." },
        { status: 500 }
      );
    }

    // ---------------------------------------------------------------
    // 4. Fire-and-forget: start mock ComfyUI generation
    //    (In production, this would enqueue a job or call an
    //     external API and a webhook would update progress.)
    // ---------------------------------------------------------------
    // let buffer: string | undefined = undefined;
    const buffer = await mockComfyUIGenerate(asset.id, prompt)

    .catch((err) =>
      console.error("[generate/image] ComfyUI mock error:", err)
    );

    console.log({ buffer })
    // ---------------------------------------------------------------
    // 5. Return the asset_id to the client
    // ---------------------------------------------------------------
    const response: GenerateImageResponse = { asset_id: asset.id, buffer };
    return NextResponse.json(response, { status: 201 });
  } catch (err) {
    console.error("[generate/image] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
