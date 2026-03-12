/**
 * /generate/image – Image Generation Page
 *
 * Clean dark-mode UI with:
 *  - Navigation bar with dashboard/gallery links
 *  - A prompt textarea
 *  - A "Generate" button
 *  - Real-time progress bar (polled via TanStack Query)
 *  - Final image display when generation completes
 *
 * State flow:
 *  1. User types a prompt and clicks Generate.
 *  2. `useMutation` POSTs to /api/generate/image → gets asset_id.
 *  3. `useQuery` polls /api/status/:id every 1s until status is
 *     "completed" or "failed".
 *  4. Progress bar animates from 0 → 100 based on `progress`.
 */
"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  ImageIcon,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Globe,
  LayoutDashboard,
  LogOut,
  ExternalLink,
} from "lucide-react";
import type {
  GenerateImageResponse,
  AssetStatusResponse,
  GenerationType,
} from "@/lib/types/asset";
import { saveLocalAsset } from "@/lib/storage/indexed-db";
import Image from "next/image";

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

async function postGenerateImage(prompt: string, generationType: GenerationType): Promise<GenerateImageResponse> {
  const res = await fetch("/api/generate/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ 
      prompt, 
      type: generationType === 'text-to-image' ? 'image' : 'video',
      generation_type: generationType 
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Generation request failed");
  }

  return res.json();
}

async function fetchAssetStatus(id: string): Promise<AssetStatusResponse> {
  const res = await fetch(`/api/status/${id}`);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to fetch status");
  }

  return res.json();
}

async function signOut(): Promise<void> {
  await fetch("/api/auth/sign-out", { method: "POST" });
}

// ---------------------------------------------------------------------------
// Progress Bar Component
// ---------------------------------------------------------------------------

interface ProgressBarProps {
  progress: number; // 0–100
  status: string;
}

function ProgressBar({ progress, status }: ProgressBarProps) {
  const clampedProgress = Math.min(100, Math.max(0, progress));

  return (
    <div className="w-full space-y-2">
      {/* Label row */}
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-1.5 text-zinc-400">
          {status === "completed" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : status === "failed" ? (
            <AlertCircle className="h-4 w-4 text-red-400" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
          )}
          {status === "completed"
            ? "Complete"
            : status === "failed"
            ? "Failed"
            : "Generating…"}
        </span>
        <span className="font-mono text-zinc-500">{clampedProgress}%</span>
      </div>

      {/* Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${
            status === "failed"
              ? "bg-red-500"
              : status === "completed"
              ? "bg-emerald-500"
              : "bg-gradient-to-r from-violet-500 to-fuchsia-500"
          }`}
          style={{ width: `${clampedProgress}%` }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Page Component
// ---------------------------------------------------------------------------

export default function GenerateImagePage() {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [generatedItem, setGeneratedItem] = useState<GenerateImageResponse | null>(null);
  const [genType, setGenType] = useState<GenerationType>("text-to-image");

  // ------ Mutation: kick off generation ------
  const generateMutation = useMutation({
    mutationFn: (p: string) => postGenerateImage(p, genType),
    onSuccess: (data) => {
      console.log({ data })
      setGeneratedItem(data);
    },
  });

  // ------ Query: poll status while generating ------
  const statusQuery = useQuery({
    queryKey: ["asset-status", generatedItem?.asset_id],
    queryFn: () => fetchAssetStatus(generatedItem?.asset_id || ''),
    enabled: Boolean(generatedItem?.asset_id), // only poll when we have an asset
    refetchInterval: (query) => {
      // Stop polling once we reach a terminal state
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") return false;
      return 1000; // poll every 1 second
    },
  });

  const isGenerating = generateMutation.isPending;
  const status = statusQuery.data?.status;
  const progress = statusQuery.data?.progress ?? 0;

  // Effect to save to IndexedDB when completed
  useEffect(() => {
    if (status === "completed" && statusQuery.data?.url && generatedItem?.asset_id) {
      // Save the generated asset locally
      saveLocalAsset(generatedItem?.asset_id, generatedItem.buffer).catch(err => {
        console.error("Failed to save asset locally:", err);
      });
    }
  }, [status, statusQuery.data?.url, generatedItem?.asset_id]);

  // Handle form submission
  function handleGenerate() {
    if (!prompt.trim() || isGenerating) return;
    // Reset previous generation
    setGeneratedItem(null);
    generateMutation.mutate(prompt);
  }

  // Handle sign out
  async function handleSignOut() {
    await signOut();
    router.push("/auth/sign-in");
    router.refresh();
  }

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
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-300 transition-colors"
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
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </nav>

      {/* Main Content */}
      <div className="flex flex-col items-center justify-start px-4 pt-16 pb-12">
        {/* Header */}
        <div className="mb-10 flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 py-1.5 text-sm text-zinc-400">
            <Sparkles className="h-4 w-4 text-violet-400" />
            AI Content Generation
          </div>
          <h1 className="text-center text-4xl font-bold tracking-tight">
            Turn your ideas into{" "}
            <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
              reality
            </span>
          </h1>
          <p className="max-w-md text-center text-zinc-500">
            Choose a mode, describe your vision, and our AI will generate it
            for you in seconds.
          </p>
        </div>

        {/* Main Card */}
        <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-2xl shadow-violet-500/5 backdrop-blur-sm">
          {/* Generation Type Selector */}
          <div className="mb-6 flex flex-wrap justify-center gap-2">
            {(["text-to-image", "image-to-video", "continue-video"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setGenType(t)}
                className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-all ${
                  genType === t
                    ? "border-violet-500 bg-violet-500/10 text-violet-400 shadow-[0_0_15px_rgba(139,92,246,0.1)]"
                    : "border-zinc-800 bg-zinc-900 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                }`}
              >
                {t.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
              </button>
            ))}
          </div>

          {/* Prompt Input */}
          <div className="space-y-4">
            <label
              htmlFor="prompt"
              className="block text-sm font-medium text-zinc-300"
            >
              {genType.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} Prompt
            </label>
            <textarea
              id="prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  handleGenerate();
                }
              }}
              placeholder={`Describe your ${genType.includes('video') ? 'video' : 'image'}...`}
              className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-800/60 px-4 py-3 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition-colors focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30"
            />

            {/* Generate Button */}
            <button
              onClick={handleGenerate}
              disabled={!prompt.trim() || isGenerating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3 text-sm font-semibold text-white transition-all hover:from-violet-500 hover:to-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate {genType.includes('video') ? 'Video' : 'Image'}
                </>
              )}
            </button>
          </div>

          {/* Error display */}
          {generateMutation.isError && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {generateMutation.error.message}
            </div>
          )}

          {/* Progress Section */}
          {generatedItem?.asset_id && (
            <div className="mt-6 space-y-6">
              <ProgressBar progress={progress} status={status ?? "pending"} />

              {/* Completed – show generated asset */}
              {status === "completed" && (
                <div className="flex flex-col items-center gap-4">
                  <div className="group relative flex h-80 w-full items-center justify-center overflow-hidden rounded-xl border border-zinc-700 bg-zinc-800/40">
                    {statusQuery.data?.url ? (
                      <>
                        {statusQuery.data.type === "video" ? (
                          <video
                            src={statusQuery.data.url}
                            className="h-full w-full object-contain"
                            controls
                            autoPlay
                            muted
                            loop
                          />
                        ) : (
                          <Image
                            src={statusQuery.data.url}
                            alt={prompt}
                            fill
                            className="object-contain"
                            unoptimized={statusQuery.data.url.startsWith('data:')}
                          />
                        )}
                        {/* External link button overlay */}
                        <a
                          href={statusQuery.data.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="absolute top-3 right-3 rounded-full bg-zinc-900/80 p-2 text-zinc-300 opacity-0 transition-opacity hover:bg-zinc-800 hover:text-white group-hover:opacity-100"
                          title="Open in new tab"
                        >
                          <ExternalLink className="h-5 w-5" />
                        </a>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-3 text-zinc-500">
                        <ImageIcon className="h-12 w-12 text-zinc-600" />
                        <span className="text-sm">
                          Image generated successfully
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-3">
                    <Link
                      href="/dashboard"
                      className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
                    >
                      View in Dashboard
                    </Link>
                    <button
                      onClick={() => {
                        setGeneratedItem(null);
                        setPrompt("");
                        generateMutation.reset();
                      }}
                      className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-medium text-white transition-all hover:from-violet-500 hover:to-fuchsia-500"
                    >
                      Generate Another
                    </button>
                  </div>
                </div>
              )}

              {/* Failed */}
              {status === "failed" && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-6">
                  <AlertCircle className="h-8 w-8 text-red-400" />
                  <p className="text-sm text-red-400">
                    Generation failed. Please try again.
                  </p>
                  <button
                    onClick={() => {
                      setGeneratedItem(null);
                      generateMutation.reset();
                    }}
                    className="rounded-lg border border-red-500/20 px-4 py-2 text-sm text-red-400 transition-colors hover:border-red-500/40"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Keyboard shortcut hint */}
        <p className="mt-4 text-xs text-zinc-600">
          Press{" "}
          <kbd className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-400">
            ⌘
          </kbd>{" "}
          +{" "}
          <kbd className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-400">
            Enter
          </kbd>{" "}
          to generate
        </p>
      </div>
    </div>
  );
}
