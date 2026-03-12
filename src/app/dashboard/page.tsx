/**
 * /dashboard – User Dashboard / My Gallery
 *
 * Shows all assets belonging to the authenticated user.
 * Each asset card displays:
 *  - The prompt used
 *  - Status (pending/processing/completed/failed)
 *  - Public/private toggle switch
 *  - Asset type (image/video)
 *  - Creation date
 *
 * Uses TanStack Query for data fetching and mutation.
 */
"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  ImageIcon,
  Video,
  Globe,
  Lock,
  Loader2,
  Plus,
  LogOut,
  LayoutDashboard,
  Clock,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import type { AssetCard, AssetStatus } from "@/lib/types/asset";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { getLocalAsset } from "@/lib/storage/indexed-db";
import Image from "next/image";

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

interface AssetsResponse {
  assets: AssetCard[];
  total: number;
  page: number;
  limit: number;
}

async function fetchMyAssets(page: number): Promise<AssetsResponse> {
  const res = await fetch(`/api/assets?page=${page}&limit=12`);
  if (!res.ok) throw new Error("Failed to fetch assets");
  return res.json();
}

async function publishAsset(assetId: string): Promise<void> {
  // 1. Get from IndexedDB
  const data = await getLocalAsset(assetId);
  if (!data) throw new Error("Local asset not found. Cannot publish.");

  // 2. Prepare file
  let file: Blob;
  if (typeof data === 'string' && data.startsWith('data:')) {
    const res = await fetch(data);
    file = await res.blob();
  } else {
    file = data as Blob;
  }

  // 3. Upload and Publish
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`/api/assets/${assetId}/publish`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to publish asset");
  }
}

async function unpublishAsset(assetId: string): Promise<void> {
  const res = await fetch(`/api/assets/${assetId}/unpublish`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to unpublish asset");
  }
}

async function signOut(): Promise<void> {
  await fetch("/api/auth/sign-out", { method: "POST" });
}

// ---------------------------------------------------------------------------
// Status Badge Component
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: AssetStatus }) {
  const config = {
    pending: {
      icon: Clock,
      text: "Pending",
      className: "text-yellow-400 bg-yellow-400/10 border-yellow-400/20",
    },
    processing: {
      icon: Loader2,
      text: "Processing",
      className: "text-violet-400 bg-violet-400/10 border-violet-400/20",
    },
    completed: {
      icon: CheckCircle2,
      text: "Completed",
      className: "text-emerald-400 bg-emerald-400/10 border-emerald-400/20",
    },
    failed: {
      icon: AlertCircle,
      text: "Failed",
      className: "text-red-400 bg-red-400/10 border-red-400/20",
    },
  };

  const { icon: Icon, text, className } = config[status];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${className}`}
    >
      <Icon
        className={`h-3 w-3 ${status === "processing" ? "animate-spin" : ""}`}
      />
      {text}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Asset Card Component
// ---------------------------------------------------------------------------

interface AssetCardItemProps {
  asset: AssetCard;
  onPublish: (id: string) => void;
  onUnpublish: (id: string) => void;
  isProcessing: boolean;
}

function AssetCardItem({
  asset,
  onPublish,
  onUnpublish,
  isProcessing,
}: AssetCardItemProps) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);

  // Try to load from IndexedDB if not published
  useEffect(() => {
    if (!asset.url && asset.status === "completed") {
      getLocalAsset(asset.id).then((data) => {
        if (data) {
          if (typeof data === "string") setLocalUrl(data);
          else setLocalUrl(URL.createObjectURL(data));
        }
      });
    }
  }, [asset.id, asset.url, asset.status]);

  const displayUrl = asset.url || localUrl;

  return (
    <div className="group rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 transition-colors hover:border-zinc-700">
      {/* Preview area */}
      <div className="relative mb-3 flex h-40 items-center justify-center overflow-hidden rounded-lg bg-zinc-800/40">
        {displayUrl && asset.status === "completed" ? (
          <>
            {asset.type === "video" ? (
              <video
                src={displayUrl}
                className="h-full w-full object-cover"
                muted
                loop
                playsInline
                onMouseOver={(e) => (e.target as HTMLVideoElement).play()}
                onMouseOut={(e) => (e.target as HTMLVideoElement).pause()}
              />
            ) : (
              <Image
                src={displayUrl}
                alt={asset.prompt}
                fill
                className="object-cover transition-transform group-hover:scale-105"
                unoptimized={displayUrl.startsWith('data:')}
              />
            )}
            <a
              href={displayUrl}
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
          <StatusBadge status={asset.status} />
          <span className="text-[10px] uppercase tracking-wider text-zinc-600 font-bold">
            {asset.generation_type?.replace(/-/g, ' ')}
          </span>
        </div>

        <p className="line-clamp-2 text-sm text-zinc-300" title={asset.prompt}>
          {asset.prompt}
        </p>

        {/* Publish / Unpublish button */}
        {asset.status === "completed" && (
          <button
            onClick={() => asset.is_public ? onUnpublish(asset.id) : onPublish(asset.id)}
            disabled={isProcessing}
            className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${asset.is_public
                ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                : "border-zinc-700 bg-zinc-800/40 text-zinc-400 hover:bg-zinc-800"
              } disabled:opacity-50`}
          >
            {isProcessing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : asset.is_public ? (
              <Globe className="h-3 w-3" />
            ) : (
              <Lock className="h-3 w-3" />
            )}
            {asset.is_public ? "Published" : "Publish to Gallery"}
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Dashboard Page
// ---------------------------------------------------------------------------

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [galleryChannel, setGalleryChannel] = useState<any>(null);

  // Fetch user's assets
  const { data, isLoading, error } = useQuery({
    queryKey: ["my-assets", page],
    queryFn: () => fetchMyAssets(page),
  });

  // Real-time updates subscription
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();

    // Subscribe to all changes in the assets table
    // RLS will ensure we only receive changes for our own assets
    const channel = supabase
      .channel("dashboard-assets")
      .on(
        "postgres_changes",
        {
          event: "*", // Listen to INSERT, UPDATE, DELETE
          schema: "public",
          table: "assets",
        },
        () => {
          // Refresh the assets list when any change occurs
          queryClient.invalidateQueries({ queryKey: ["my-assets"] });
        }
      )
      .subscribe();

    // Initialize public-gallery channel for broadcasting updates
    const gChannel = supabase.channel("public-gallery");
    gChannel.subscribe();
    setGalleryChannel(gChannel);

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(gChannel);
    };
  }, [queryClient]);

  // Mutations
  const publishMutation = useMutation({
    mutationFn: publishAsset,
    onMutate: (id) => setProcessingId(id),
    onSuccess: () => {
      // Broadcast refresh to gallery
      if (galleryChannel) {
        galleryChannel.send({
          type: "broadcast",
          event: "refresh",
          payload: {},
        });
      }
    },
    onSettled: () => {
      setProcessingId(null);
      queryClient.invalidateQueries({ queryKey: ["my-assets"] });
    },
    onError: (err: Error) => alert(err.message),
  });

  const unpublishMutation = useMutation({
    mutationFn: unpublishAsset,
    onMutate: (id) => setProcessingId(id),
    onSuccess: () => {
      // Broadcast refresh to gallery
      if (galleryChannel) {
        galleryChannel.send({
          type: "broadcast",
          event: "refresh",
          payload: {},
        });
      }
    },
    onSettled: () => {
      setProcessingId(null);
      queryClient.invalidateQueries({ queryKey: ["my-assets"] });
    },
  });

  // Sign out
  async function handleSignOut() {
    await signOut();
    router.push("/auth/sign-in");
    router.refresh();
  }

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
              href="/dashboard"
              className="flex items-center gap-2 text-sm font-semibold text-white"
            >
              <Sparkles className="h-5 w-5 text-violet-400" />
              GenAI Studio
            </Link>
            <div className="flex items-center gap-1">
              <Link
                href="/dashboard"
                className="flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                My Assets
              </Link>
              <Link
                href="/gallery"
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                <Globe className="h-3.5 w-3.5" />
                Public Gallery
              </Link>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/generate/image"
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white transition-all hover:from-violet-500 hover:to-fuchsia-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Generate
            </Link>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold">My Assets</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Manage your generated images and videos locally. Publish to the gallery to share with others.
          </p>
        </div>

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
            Failed to load assets. Please try again.
          </div>
        )}

        {/* Empty state */}
        {!isLoading && !error && assets.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <ImageIcon className="mb-4 h-16 w-16 text-zinc-700" />
            <h2 className="text-lg font-semibold text-zinc-300">
              No assets yet
            </h2>
            <p className="mt-1 max-w-sm text-sm text-zinc-500">
              Generate your first AI creation to get started. Your creations are stored locally until published.
            </p>
            <Link
              href="/generate/image"
              className="mt-6 flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3 text-sm font-semibold text-white transition-all hover:from-violet-500 hover:to-fuchsia-500"
            >
              <Sparkles className="h-4 w-4" />
              Generate Creation
            </Link>
          </div>
        )}

        {/* Assets Grid */}
        {assets.length > 0 && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {assets.map((asset) => (
                <AssetCardItem
                  key={asset.id}
                  asset={asset}
                  onPublish={(id) => publishMutation.mutate(id)}
                  onUnpublish={(id) => unpublishMutation.mutate(id)}
                  isProcessing={processingId === asset.id}
                />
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
