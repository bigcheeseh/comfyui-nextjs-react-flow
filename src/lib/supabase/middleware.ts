/**
 * Supabase Middleware Session Handler
 *
 * Runs on EVERY page navigation (not API routes) to:
 *  1. Auto-refresh expired access tokens using the refresh token
 *  2. Redirect unauthenticated users from protected pages
 *  3. Redirect authenticated users away from auth pages
 *
 * WHY a separate `createServerClient` here?
 * -----------------------------------------
 * Next.js middleware receives (request, response) objects, NOT the
 * `cookies()` function from `next/headers`. So we MUST create the
 * Supabase client with request/response cookie adapters — this is
 * a different API from `server.ts` which uses `cookies()`.
 *
 * This is NOT duplication — it's two different cookie transport
 * mechanisms required by Next.js architecture:
 *   • middleware.ts  → request.cookies / response.cookies
 *   • server.ts     → cookies() from next/headers
 *
 * IS THIS HEAVY?
 * --------------
 * `createServerClient()` is lightweight — it just creates a JS object
 * with cookie adapters (~0ms). The actual cost is `auth.getUser()` which
 * makes ONE network call to Supabase to verify/refresh the JWT (~50ms).
 * This only runs on page navigations, NOT on API calls (we exclude /api).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  // Guard: if env vars are not set, skip session refresh
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
  ) {
    return supabaseResponse;
  }

  // Create Supabase client with request/response cookie adapters
  // (different from server.ts which uses cookies() from next/headers)
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // Set cookies on the request (for downstream handlers)
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          // Create a fresh response that inherits the modified request
          supabaseResponse = NextResponse.next({ request });
          // Set cookies on the response (for the browser)
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // ─── Token Refresh ────────────────────────────────────────────
  // This is the ONLY place tokens get refreshed.
  // If the access_token is expired, the SDK automatically uses
  // the refresh_token to get a new pair and writes them to cookies
  // via the setAll() callback above.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // ─── Route Protection ─────────────────────────────────────────
  const pathname = request.nextUrl.pathname;

  // Protected routes: must be authenticated
  const isProtectedRoute =
    pathname.startsWith("/generate") ||
    pathname.startsWith("/dashboard");

  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/sign-in";
    url.searchParams.set("redirect", pathname);
    return NextResponse.redirect(url);
  }

  // Auth routes: redirect authenticated users to dashboard
  const isAuthRoute = pathname.startsWith("/auth");
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
