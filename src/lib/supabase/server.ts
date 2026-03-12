import "server-only";

/**
 * Supabase Server Client (Cookie-based Auth)
 *
 * Uses @supabase/ssr to create a server-side Supabase client
 * that reads/writes auth tokens from cookies. This ensures
 * Row-Level Security (RLS) policies work correctly per-user.
 *
 * WHY this exists alongside middleware.ts:
 * ----------------------------------------
 * This file uses `cookies()` from `next/headers` — which is only
 * available in Server Components, Route Handlers, and Server Actions.
 * Middleware can't use `cookies()` — it uses request/response objects
 * instead. So these are two DIFFERENT cookie transports, not duplication.
 *
 * • middleware.ts  → request.cookies / response.cookies (for middleware)
 * • server.ts     → cookies() from next/headers (for everything else)
 */
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * Creates an authenticated Supabase client for use in
 * Server Components, Route Handlers, and Server Actions.
 *
 * Uses the user's cookies → RLS policies filter by auth.uid().
 * Lightweight: just creates a JS object with cookie adapters.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method is called from a Server Component
            // where cookies cannot be set. This can be safely ignored
            // if middleware is refreshing the session.
          }
        },
      },
    }
  );
}

/**
 * Creates a Supabase admin client using the service role key.
 * Bypasses RLS – use only for server-side background tasks.
 */
export function createAdminSupabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_DEFAULT_KEY!
  );
}
