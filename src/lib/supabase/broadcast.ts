import "server-only";

/**
 * Supabase Broadcast Utility
 *
 * Sends broadcast messages through Supabase Realtime channels.
 * Used to notify clients of changes that RLS would otherwise hide —
 * e.g. when an asset is unpublished, other users lose SELECT access
 * to the row, so postgres_changes won't fire for them.
 *
 * Broadcast is NOT subject to RLS, so all subscribed clients receive it.
 */
import { createAdminSupabaseClient } from "@/lib/supabase/server";

/**
 * Broadcasts a gallery change event to all connected clients.
 * Non-fatal: errors are logged but never thrown.
 */
export async function broadcastGalleryChange(
  assetId: string,
  action: "unpublished" | "toggled-private"
): Promise<void> {
  try {
    const admin = createAdminSupabaseClient();
    const channel = admin.channel("gallery-changes");
    await channel.send({
      type: "broadcast",
      event: "gallery-changed",
      payload: { asset_id: assetId, action },
    });
    await admin.removeChannel(channel);
  } catch (err) {
    console.warn("[broadcast] Gallery change broadcast error (non-fatal):", err);
  }
}
