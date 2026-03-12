import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { uploadAsset } from "@/services/storage.service";

/**
 * POST /api/assets/:id/publish
 * 
 * Logic:
 * 1. Authenticate user.
 * 2. Verify ownership of asset.
 * 3. Receive file (Blob) from client.
 * 4. Run safety checks (mock).
 * 5. Upload to Supabase Storage.
 * 6. Update DB record: is_public = true, s3_key = path.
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

    // 3. Get file from body
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // 4. Safety checks (DUMP/MOCK)
    // Refuse if prompt contains 'illegal'
    if (asset.prompt.toLowerCase().includes("illegal")) {
      return NextResponse.json(
        { error: "Safety check failed: Prohibited content detected." },
        { status: 400 }
      );
    }

    // 5. Upload to Storage
    const storagePath = `public/${user.id}/${asset.id}/published-${Date.now()}.${asset.type === 'video' ? 'mp4' : 'png'}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    
    await uploadAsset(storagePath, buffer, file.type);

    // 6. Update DB record
    const { data: updated, error: updateError } = await supabase
      .from("assets")
      .update({
        is_public: true,
        s3_key: storagePath,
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
    console.error("[publish] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
