/**
 * GET /api/status/:id
 *
 * Returns the current generation status for a given asset.
 *
 * Response shape:
 *  { status: AssetStatus, progress: number, s3_key: string | null }
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AssetStatusResponse } from "@/lib/types/asset";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Authenticate – only the owning user should see their asset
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

    // Fetch the asset from Supabase
    const { data: asset, error: fetchError } = await supabase
      .from("assets")
      .select("status, progress, s3_key")
      .eq("id", id)
      .eq("user_id", user.id) // ensure ownership
      .single();

    if (fetchError || !asset) {
      return NextResponse.json(
        { error: "Asset not found." },
        { status: 404 }
      );
    }

    const response: AssetStatusResponse = {
      status: asset.status,
      progress: asset.progress,
      s3_key: asset.s3_key,
      url: undefined,
    };

    return NextResponse.json(response);
  } catch (err) {
    console.error("[status] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
