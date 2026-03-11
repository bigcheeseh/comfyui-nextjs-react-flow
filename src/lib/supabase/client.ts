/**
 * Supabase Browser Client (Cookie-based Auth)
 *
 * Uses @supabase/ssr to create a client-side Supabase client
 * that stores auth tokens in browser cookies (matching the
 * server-side client so sessions are shared across SSR/CSR).
 */
import { createBrowserClient } from "@supabase/ssr";

export function createBrowserSupabaseClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY!
  );
}
