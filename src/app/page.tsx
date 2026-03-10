/**
 * Root page – redirects to /generate/image
 */
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/generate/image");
}
