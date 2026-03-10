/**
 * Supabase Server Client
 *
 * Creates a Supabase client suitable for use in Route Handlers
 * and Server Components. It reads the auth token from the
 * incoming request headers so that Row-Level Security (RLS)
 * policies are evaluated against the current user.
 */
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

/**
 * Returns an authenticated Supabase client for server-side usage.
 * The client forwards the Authorization header from the incoming
 * request so that `supabase.auth.getUser()` resolves correctly.
 */
export async function createServerSupabaseClient() {
  const headersList = await headers();
  const authorization = headersList.get("authorization") ?? "";

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
    }
  );

  return supabase;
}
