/**
 * Next.js Middleware
 *
 * Runs on PAGE navigations only (not API routes) to:
 *  1. Refresh expired Supabase auth sessions (token auto-refresh)
 *  2. Redirect unauthenticated users away from protected routes
 *  3. Redirect authenticated users away from auth pages
 *
 * API routes (/api/*) are EXCLUDED because they handle their own
 * authentication via supabase.auth.getUser() — running middleware
 * on API routes would cause double auth calls (wasteful).
 *
 * Flow:
 *  Browser navigates to /dashboard
 *    → middleware runs → refreshes tokens → checks auth → passes through
 *    → page loads → client-side fetches /api/assets
 *    → middleware SKIPPED (excluded) → API route verifies auth itself
 */
import { updateSession } from "@/lib/supabase/middleware";
import type { NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match page routes only. Excludes:
     *  - /api/*          (API routes handle their own auth)
     *  - /_next/static   (static files)
     *  - /_next/image    (image optimization)
     *  - favicon.ico, sitemap.xml, robots.txt
     *  - Static assets (svg, png, jpg, etc.)
     */
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
