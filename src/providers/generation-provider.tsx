"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { saveLocalAsset } from "@/lib/storage/indexed-db";
import type { AssetStatusResponse } from "@/lib/types/asset";

// ---------------------------------------------------------------------------
// Context & Hook
// ---------------------------------------------------------------------------

interface GenerationContextType {
  activeIds: string[];
  trackGeneration: (id: string) => void;
  isGenerating: (id: string) => boolean;
}

const GenerationContext = createContext<GenerationContextType | undefined>(undefined);

export function useGenerationTracker() {
  const context = useContext(GenerationContext);
  if (!context) {
    throw new Error("useGenerationTracker must be used within a GenerationProvider");
  }
  return context;
}

// ---------------------------------------------------------------------------
// Polling Item Component
// ---------------------------------------------------------------------------

/**
 * An invisible component that polls for a single asset's status.
 * It handles the IndexedDB storage when generation is complete.
 */
function GenerationPoller({
  id,
  onComplete
}: {
  id: string;
  onComplete: (id: string) => void;
}) {
  const queryClient = useQueryClient();

  const { data } = useQuery<AssetStatusResponse>({
    queryKey: ["asset-status", id],
    queryFn: async () => {
      const res = await fetch(`/api/status/${id}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") {
        return false;
      }
      return 1500;
    },
    staleTime: 0,
    gcTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (data?.status === "completed") {
      if (data.buffer) {
        console.log(`[GenerationTracker] Saving asset ${id} to IndexedDB...`);
        saveLocalAsset(id, data.buffer)
          .then(async () => {
            console.log(`[GenerationTracker] Asset ${id} saved. Invalidating queries...`);

            // 1. Invalidate status query for the specific asset
            // await queryClient.invalidateQueries({ queryKey: ["asset-status", id] });
            // 2. Invalidate assets list for the dashboard
            await queryClient.invalidateQueries({ queryKey: ["my-assets"] });

            onComplete(id);
          })
          .catch((err) => {
            console.error(`[GenerationTracker] Failed to save asset ${id}:`, err);
            onComplete(id);
          });
      } else {
        console.warn(`[GenerationTracker] Asset ${id} completed but no buffer received.`);
        onComplete(id);
      }
    } else if (data?.status === "failed") {
      console.error(`[GenerationTracker] Generation failed for ${id}.`);
      queryClient.invalidateQueries({ queryKey: ["my-assets"] });
      onComplete(id);
    }
  }, [id, data, onComplete, queryClient]);

  return null;
}

// ---------------------------------------------------------------------------
// Provider Component
// ---------------------------------------------------------------------------

export function GenerationProvider({ children }: { children: ReactNode }) {
  const [activeIds, setActiveIds] = useState<string[]>([]);

  useEffect(() => {

    return () => {
      const stored = localStorage.getItem("pending_generations");
      if (stored) {
        try {
          const ids = JSON.parse(stored);
          if (Array.isArray(ids)) setActiveIds(ids);
        } catch (e) {
          console.error("Failed to parse pending_generations", e);
        }
      }
      localStorage.removeItem("pending_generations");
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("pending_generations", JSON.stringify(activeIds));
  }, [activeIds]);

  const trackGeneration = useCallback((id: string) => {
    setActiveIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const onComplete = useCallback((id: string) => {
    setActiveIds((prev) => prev.filter((activeId) => activeId !== id));
  }, []);

  const isGenerating = useCallback((id: string) => {
    return activeIds.includes(id);
  }, [activeIds]);

  const value = {
    activeIds,
    trackGeneration,
    isGenerating,
  };

  return (
    <GenerationContext.Provider value={value}>
      {children}
      {activeIds.map((id) => (
        <GenerationPoller key={id} id={id} onComplete={onComplete} />
      ))}
    </GenerationContext.Provider>
  );
}
