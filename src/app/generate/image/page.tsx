/**
 * /generate/image – Image Generation Page
 *
 * Clean dark-mode UI with:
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

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Sparkles,
  ImageIcon,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import type {
  GenerateImageResponse,
  AssetStatusResponse,
} from "@/lib/types/asset";

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

async function postGenerateImage(prompt: string): Promise<GenerateImageResponse> {
  const res = await fetch("/api/generate/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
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
  const [prompt, setPrompt] = useState("");
  const [assetId, setAssetId] = useState<string | null>(null);

  // ------ Mutation: kick off generation ------
  const generateMutation = useMutation({
    mutationFn: (p: string) => postGenerateImage(p),
    onSuccess: (data) => {
      setAssetId(data.asset_id);
    },
  });

  // ------ Query: poll status while generating ------
  const statusQuery = useQuery({
    queryKey: ["asset-status", assetId],
    queryFn: () => fetchAssetStatus(assetId!),
    enabled: !!assetId, // only poll when we have an asset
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
  const isTerminal = status === "completed" || status === "failed";

  // Handle form submission
  function handleGenerate() {
    if (!prompt.trim() || isGenerating) return;
    // Reset previous generation
    setAssetId(null);
    generateMutation.mutate(prompt);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-start bg-zinc-950 px-4 pt-24 pb-12 text-white">
      {/* Header */}
      <div className="mb-10 flex flex-col items-center gap-3">
        <div className="flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-4 py-1.5 text-sm text-zinc-400">
          <Sparkles className="h-4 w-4 text-violet-400" />
          AI Image Generation
        </div>
        <h1 className="text-center text-4xl font-bold tracking-tight">
          Turn your ideas into{" "}
          <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
            stunning images
          </span>
        </h1>
        <p className="max-w-md text-center text-zinc-500">
          Describe the image you want to create and our AI will generate it for you
          in seconds.
        </p>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-2xl shadow-violet-500/5 backdrop-blur-sm">
        {/* Prompt Input */}
        <div className="space-y-4">
          <label
            htmlFor="prompt"
            className="block text-sm font-medium text-zinc-300"
          >
            Prompt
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
            placeholder='e.g. "A futuristic cityscape at sunset, cyberpunk style, neon lights reflecting on wet streets"'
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
                Submitting…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Image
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
        {assetId && (
          <div className="mt-6 space-y-6">
            <ProgressBar progress={progress} status={status ?? "pending"} />

            {/* Completed – show placeholder image */}
            {status === "completed" && (
              <div className="flex flex-col items-center gap-4">
                <div className="flex h-64 w-full items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800/40">
                  <div className="flex flex-col items-center gap-3 text-zinc-500">
                    <ImageIcon className="h-12 w-12 text-zinc-600" />
                    <span className="text-sm">
                      Image generated successfully
                    </span>
                    <span className="font-mono text-xs text-zinc-600">
                      {statusQuery.data?.s3_key}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setAssetId(null);
                    setPrompt("");
                    generateMutation.reset();
                  }}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300"
                >
                  Generate Another
                </button>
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
                    setAssetId(null);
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
  );
}
