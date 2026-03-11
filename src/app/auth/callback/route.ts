/**
 * GET /auth/callback
 *
 * Handles the OAuth/email confirmation callback from Supabase.
 * Exchanges the auth code for a session and redirects the user
 * to their intended destination.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // If something went wrong, redirect to sign-in with error
  return NextResponse.redirect(`${origin}/auth/sign-in?error=callback_failed`);
}
