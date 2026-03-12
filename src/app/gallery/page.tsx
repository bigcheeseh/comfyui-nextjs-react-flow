/**
 * /gallery – Public Gallery
 *
 * Displays all public assets from all users.
 * No authentication required – anyone can browse this page.
 * Useful for discovering AI-generated content shared by the community.
 */
"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  Sparkles,
  ImageIcon,
  Video,
  Globe,
  Loader2,
  LayoutDashboard,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import type { AssetType } from "@/lib/types/asset";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import Image from "next/image";

// ---------------------------------------------------------------------------
// API helper
// ---------------------------------------------------------------------------

interface PublicAsset {
  id: string;
  prompt: string;
  type: AssetType;
  s3_key: string | null;
  is_public: boolean;
  created_at: string;
  url: string | null;
}

interface PublicAssetsResponse {
  assets: PublicAsset[];
  total: number;
  page: number;
  limit: number;
}

async function fetchPublicAssets(page: number): Promise<PublicAssetsResponse> {
  const res = await fetch(`/api/assets/public?page=${page}&limit=12`);
  if (!res.ok) throw new Error("Failed to fetch public assets");
  return res.json();
}

// ---------------------------------------------------------------------------
// Public Gallery Page
// ---------------------------------------------------------------------------

export default function GalleryPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-assets", page],
    queryFn: () => fetchPublicAssets(page),
  });

  // Real-time updates subscription
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();

    // 1. postgres_changes: fires when a NEW public asset appears or an
    //    existing public asset is updated (RLS allows SELECT on is_public = true).
    //    NOTE: This will NOT fire when another user sets is_public = false,
    //    because the viewer loses RLS access to the row before the event
    //    is delivered.
    const pgChannel = supabase
      .channel("public-gallery-pg")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["public-assets"] });
        }
      )
      .subscribe();

    // 2. Broadcast channel: The server API routes broadcast a message on
    //    "gallery-changes" whenever an asset is published/unpublished.
    //    Broadcast is NOT subject to RLS, so all gallery viewers receive it
    //    even when the row becomes invisible due to is_public = false.
    const broadcastChannel = supabase
      .channel("gallery-changes")
      .on("broadcast", { event: "gallery-changed" }, () => {
        queryClient.invalidateQueries({ queryKey: ["public-assets"] });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(pgChannel);
      supabase.removeChannel(broadcastChannel);
    };
  }, [queryClient]);

  const assets = data?.assets ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / 12);

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      {/* Navigation Bar */}
      <nav className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold text-white"
            >
              <Sparkles className="h-5 w-5 text-violet-400" />
              GenAI Studio
            </Link>
            <div className="flex items-center gap-1">
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                My Assets
              </Link>
              <Link
                href="/gallery"
                className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200"
              >
                <Globe className="h-3.5 w-3.5" />
                Public Gallery
              </Link>
            </div>
          </div>
          <Link
            href="/auth/sign-in"
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
          >
            Sign In
          </Link>
        </div>
      </nav>

      {/* Header */}
      <div className="mx-auto max-w-7xl px-6 pt-8 pb-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 py-1.5 text-sm text-zinc-400">
            <Globe className="h-4 w-4 text-emerald-400" />
            Public Gallery
          </div>
          <h1 className="text-3xl font-bold">
            Community{" "}
            <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
              Creations
            </span>
          </h1>
          <p className="max-w-md text-sm text-zinc-500">
            Browse stunning AI-generated images and videos shared by our
            community.
          </p>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Loading */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-violet-400" />
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            <AlertCircle className="h-4 w-4" />
            Failed to load gallery. Please try again.
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !error && assets.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Globe className="mb-4 h-16 w-16 text-zinc-700" />
            <h2 className="text-lg font-semibold text-zinc-300">
              No public assets yet
            </h2>
            <p className="mt-1 max-w-sm text-sm text-zinc-500">
              Be the first to share an AI-generated creation with the community!
            </p>
            <Link
              href="/auth/sign-up"
              className="mt-6 flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3 text-sm font-semibold text-white transition-all hover:from-violet-500 hover:to-fuchsia-500"
            >
              <Sparkles className="h-4 w-4" />
              Get Started
            </Link>
          </div>
        )}

        {/* Assets Grid */}
        {assets.length > 0 && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {assets.map((asset) => (
                <div
                  key={asset.id}
                  className="group rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 transition-colors hover:border-zinc-700"
                >
                  {/* Preview — show actual image/video */}
                  <div className="relative mb-3 flex h-40 items-center justify-center overflow-hidden rounded-lg bg-zinc-800/40">
                    {asset.url ? (
                      <>
                        {asset.type === "video" ? (
                          <video
                            src={asset.url}
                            className="h-full w-full object-cover"
                            muted
                            loop
                            playsInline
                            onMouseOver={(e) => (e.target as HTMLVideoElement).play()}
                            onMouseOut={(e) => (e.target as HTMLVideoElement).pause()}
                          />
                        ) : (
                          <Image
                            src={asset.url}
                            alt={asset.prompt}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            loading="lazy"
                            width={200}
                            height={200}
                          />
                        )}
                        {/* External link button overlay */}
                        <a
                          href={asset.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="absolute top-2 right-2 rounded-full bg-zinc-900/80 p-1.5 text-zinc-300 opacity-0 transition-opacity hover:bg-zinc-800 hover:text-white group-hover:opacity-100"
                          title="Open in new tab"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </>
                    ) : asset.type === "video" ? (
                      <Video className="h-10 w-10 text-zinc-600" />
                    ) : (
                      <ImageIcon className="h-10 w-10 text-zinc-600" />
                    )}
                  </div>

                  {/* Info */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-xs font-medium text-emerald-400">
                        <Globe className="h-3 w-3" />
                        Public
                      </span>
                      <span className="text-xs uppercase tracking-wider text-zinc-600">
                        {asset.type}
                      </span>
                    </div>
                    <p
                      className="line-clamp-2 text-sm text-zinc-300"
                      title={asset.prompt}
                    >
                      {asset.prompt}
                    </p>
                    <p className="text-xs text-zinc-600">
                      {new Date(asset.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-zinc-600 disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-xs text-zinc-500">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:border-zinc-600 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
