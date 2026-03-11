/**
 * Root page – redirects to /dashboard for authenticated users,
 * or /auth/sign-in for unauthenticated users (handled by middleware).
 */
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/dashboard");
}
