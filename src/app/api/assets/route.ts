/**
 * GET /api/assets
 *
 * Returns the current user's assets for the dashboard gallery.
 * Generates signed URLs for private assets so the client can display them.
 * Supports pagination via `page` and `limit` query params.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getSignedUrlForAsset,
  getPublicUrl,
} from "@/services/storage.service";

export async function GET(request: NextRequest) {
  try {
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

    // Parse pagination params
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(50, parseInt(searchParams.get("limit") ?? "20", 10));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Fetch user's assets ordered by newest first
    const { data: assets, error: fetchError, count } = await supabase
      .from("assets")
      .select("id, prompt, type, status, s3_key, is_public, created_at", {
        count: "exact",
      })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (fetchError) {
      console.error("[assets] Fetch error:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch assets." },
        { status: 500 }
      );
    }

    // Resolve URLs for each completed asset
    const assetsWithUrls = await Promise.all(
      (assets ?? []).map(async (asset) => {
        let url: string | null = null;

        if (asset.s3_key && asset.status === "completed") {
          try {
            if (asset.is_public) {
              // Public assets get a permanent public URL
              url = getPublicUrl(asset.s3_key);
            } else {
              // Private assets get a time-limited signed URL (1 hour)
              url = await getSignedUrlForAsset(asset.s3_key, 3600);
            }
          } catch (err) {
            console.warn(`[assets] Failed to get URL for ${asset.id}:`, err);
          }
        }

        return { ...asset, url };
      })
    );

    return NextResponse.json({
      assets: assetsWithUrls,
      total: count ?? 0,
      page,
      limit,
    });
  } catch (err) {
    console.error("[assets] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
