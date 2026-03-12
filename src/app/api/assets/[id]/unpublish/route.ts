import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { deleteAsset } from "@/services/storage.service";

/**
 * POST /api/assets/:id/unpublish
 * 
 * Logic:
 * 1. Authenticate user.
 * 2. Verify ownership.
 * 3. Delete from Supabase Storage.
 * 4. Update DB record: is_public = false, s3_key = null.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createServerSupabaseClient();
    
    // 1. Auth
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 2. Fetch asset + check ownership
    const { data: asset, error: fetchError } = await supabase
      .from("assets")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    // 3. Delete from Storage if exists
    if (asset.s3_key) {
      try {
        await deleteAsset(asset.s3_key);
      } catch (err) {
        console.warn(`[unpublish] Storage delete error for ${id}:`, err);
      }
    }

    // 4. Update DB record
    const { data: updated, error: updateError } = await supabase
      .from("assets")
      .update({
        is_public: false,
        s3_key: null,
        updated_at: new Date().toISOString()
      })
      .eq("id", id)
      .select()
      .single();

    if (updateError) {
      throw updateError;
    }

    return NextResponse.json(updated);
  } catch (err) {
    console.error("[unpublish] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
