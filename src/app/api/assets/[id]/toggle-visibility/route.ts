/**
 * PATCH /api/assets/:id/toggle-visibility
 *
 * Toggles the public/private visibility of an asset.
 *
 * Flow:
 *  1. Authenticate the user.
 *  2. Verify the user owns the asset.
 *  3. Move the file in S3 between private/ and public/ prefixes.
 *  4. Update the Supabase record with the new key and is_public flag.
 *  5. Return the updated asset.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { togglePublicStatus } from "@/services/storage.service";
import { broadcastGalleryChange } from "@/lib/supabase/broadcast";

export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // 1. Authenticate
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

    // 2. Verify ownership
    const { data: asset, error: fetchError } = await supabase
      .from("assets")
      .select("id, user_id, s3_key, is_public")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchError || !asset) {
      return NextResponse.json(
        { error: "Asset not found." },
        { status: 404 }
      );
    }

    if (!asset.s3_key) {
      return NextResponse.json(
        { error: "Asset has not been generated yet." },
        { status: 400 }
      );
    }

    // 3 & 4. Toggle in S3 and update Supabase
    await togglePublicStatus(id);

    // 5. Return updated record
    const { data: updated } = await supabase
      .from("assets")
      .select("id, is_public, s3_key")
      .eq("id", id)
      .single();

    // 6. Broadcast gallery change when toggling to private.
    //    postgres_changes won't fire for other users because RLS hides
    //    the row once is_public becomes false. No broadcast needed when
    //    toggling to public — the normal postgres_changes SELECT event works.
    if (!updated?.is_public) {
      await broadcastGalleryChange(id, "toggled-private");
    }

    return NextResponse.json(updated);
  } catch (err) {
    console.error("[toggle-visibility] Error:", err);
    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
