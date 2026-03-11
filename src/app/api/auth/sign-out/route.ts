/**
 * POST /api/auth/sign-out
 *
 * Signs the user out by clearing the Supabase session.
 * Redirects to the sign-in page.
 */
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();

  return NextResponse.json({ success: true });
}
