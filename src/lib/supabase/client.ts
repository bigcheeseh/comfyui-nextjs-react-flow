/**
 * Supabase Browser Client
 *
 * Singleton client used on the client-side (React components).
 * Reads the public env vars that are exposed to the browser.
 */
import { createClient } from "@supabase/supabase-js";

export const supabaseBrowser = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);
