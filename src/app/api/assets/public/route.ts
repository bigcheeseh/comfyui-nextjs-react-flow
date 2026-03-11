/**
 * GET /api/assets/public
 *
 * Returns all public assets for the public gallery.
 * No authentication required – anyone can browse public content.
 * Generates permanent public URLs for each asset.
 * Supports pagination via `page` and `limit` query params.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicUrl } from "@/services/storage.service";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();

    // Parse pagination params
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(50, parseInt(searchParams.get("limit") ?? "20", 10));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Fetch all public + completed assets, newest first
    const { data: assets, error, count } = await supabase
      .from("assets")
      .select("id, prompt, type, s3_key, is_public, created_at", {
        count: "exact",
      })
      .eq("is_public", true)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      console.error("[public-assets] Fetch error:", error);
      return NextResponse.json(
        { error: "Failed to fetch public assets." },
        { status: 500 }
      );
    }

    // Resolve public URLs for each asset
    const assetsWithUrls = (assets ?? []).map((asset) => ({
      ...asset,
      url: asset.s3_key ? getPublicUrl(asset.s3_key) : null,
    }));

    return NextResponse.json({
      assets: assetsWithUrls,
      total: count ?? 0,
      page,
      limit,
    });
  } catch (err) {
    console.error("[public-assets] Unexpected error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
