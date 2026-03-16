"use client";

import { memo, useState, useEffect, useCallback, useRef } from "react";
import { Handle, Position, useReactFlow } from "@xyflow/react";
import { NodeResizer } from '@xyflow/react';
import { Loader2, Image as ImageIcon, Video, AlertCircle, Play, Upload, X, Maximize2 } from "lucide-react";
import type { GenerationType } from "@/lib/types/asset";
import Image from "next/image";
import { useGenerationTracker } from "@/providers/generation-provider";
import { useQuery } from "@tanstack/react-query";

export type NodeType = GenerationType;

interface NodeData {
  nodeType: NodeType;
  prompt: string;
  width: number;
  height: number;
  files: Record<string, File | string>; // key: handle id, value: File or URL
  onGenerate: (nodeId: string, prompt: string, width: number, height: number, files: File[]) => void;
  status?: string;
  progress?: number;
  resultUrl?: string;
  assetId?: string;
  onChangePrompt: (nodeId: string, prompt: string) => void;
  onChangeWidth: (nodeId: string, width: number) => void;
  onChangeHeight: (nodeId: string, height: number) => void;
  onUploadFile: (nodeId: string, handleId: string, file: File | string) => void;
  onComplete?: (nodeId: string, resultUrl: string) => void;
}

const TYPE_CONFIG: Record<NodeType, { inputs: { id: string, type: "image" | "video", label: string }[], output: "image" | "video", title: string, color: string, defaultWidth: number, defaultHeight: number, maxWidth: number, maxHeight: number }> = {
  "text-to-image": { inputs: [], output: "image", title: "Text to Image", color: "border-blue-500", defaultWidth: 720, defaultHeight: 1280, maxWidth: 1920, maxHeight: 1920 },
  "edit-image": {
    inputs: [
      { id: "image_1", type: "image", label: "Image 1" },
      { id: "image_2", type: "image", label: "Image 2" },
      { id: "image_3", type: "image", label: "Image 3" },
    ],
    output: "image", title: "Edit Image", color: "border-indigo-500", defaultWidth: 720, defaultHeight: 1280, maxWidth: 1920, maxHeight: 1920
  },
  "text-to-video": { inputs: [], output: "video", title: "Text to Video", color: "border-purple-500", defaultWidth: 480, defaultHeight: 832, maxWidth: 1280, maxHeight: 1280 },
  "image-to-video": {
    inputs: [{ id: "image_1", type: "image", label: "Image Input" }],
    output: "video", title: "Image to Video", color: "border-fuchsia-500", defaultWidth: 480, defaultHeight: 832, maxWidth: 1280, maxHeight: 1280
  },
  "continue-video": {
    inputs: [{ id: "video_1", type: "video", label: "Video Input" }],
    output: "video", title: "Continue Video", color: "border-pink-500", defaultWidth: 480, defaultHeight: 832, maxWidth: 1280, maxHeight: 1280
  },
  "digital-illustration": {
    inputs: [],
    output: "image", title: "Digital Illustration", color: "border-yellow-500", defaultWidth: 1728, defaultHeight: 1152, maxWidth: 2048, maxHeight: 2048
  },
};

function GenerationNodeComponent({ id, data, selected }: { id: string; data: NodeData; selected?: boolean }) {
  const config = TYPE_CONFIG[data.nodeType];
  const { trackGeneration, isGenerating } = useGenerationTracker();
  const { deleteElements } = useReactFlow();
  const [isResizerVisible, setIsResizerVisible] = useState(false);
  const nodeRef = useRef<HTMLDivElement>(null);

  const width = data.width || config.defaultWidth;
  const height = data.height || config.defaultHeight;

  const handleDelete = useCallback(() => {
    deleteElements({ nodes: [{ id }] });
  }, [id, deleteElements]);

  // Click outside to hide resizer
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (nodeRef.current && !nodeRef.current.contains(event.target as Node)) {
        setIsResizerVisible(false);
      }
    }
    
    // Also close on background click from React Flow
    if (isResizerVisible) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isResizerVisible]);

  // Track status polling if assetId exists
  const { data: statusData } = useQuery({
    queryKey: ["asset-status", data.assetId],
    queryFn: async () => {
      const res = await fetch(`/api/status/${data.assetId}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: Boolean(data.assetId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") return false;
      return 1000;
    },
  });

  const status = statusData?.status || data.status || "idle";
  const progress = statusData?.progress || data.progress || 0;
  const resultUrl = statusData?.url || data.resultUrl;
  const isGeneratingNode = status === "pending" || status === "processing" || isGenerating(data.assetId || "");

  // Sync resultUrl to parent when completed
  useEffect(() => {
    if (status === "completed" && resultUrl && data.onComplete) {
      data.onComplete(id, resultUrl);
    }
  }, [status, resultUrl, id, data.onComplete]);

  const handleGenerate = () => {
    // Collect files
    const filesArray: File[] = [];
    Object.values(data.files).forEach(val => {
      if (val instanceof File) {
        filesArray.push(val);
      }
    });
    data.onGenerate(id, data.prompt, width, height, filesArray);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, handleId: string) => {
    if (e.target.files && e.target.files.length > 0) {
      data.onUploadFile(id, handleId, e.target.files[0]);
    }
  };

  return (
    <div ref={nodeRef} className="h-full w-full relative" onClick={(e) => {
      // Prevent node clicks from hiding it immediately if we just toggled it
      e.stopPropagation();
    }}>
      <NodeResizer minWidth={300} minHeight={200} isVisible={isResizerVisible} />
      <div className={`h-full w-full flex flex-col p-2 rounded-xl border bg-zinc-900/90 shadow-2xl backdrop-blur-md ${config.color} relative`}>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2 font-semibold text-zinc-100">
            {config.output === "video" ? <Video className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
            {config.title}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">
              {status}
            </span>
            <button 
              onClick={handleDelete}
              className="text-zinc-500 hover:text-red-400 transition-colors"
              title="Delete node"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col p-4 space-y-4 nodrag">
          {/* Prompt */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Prompt</label>
            <textarea
              value={data.prompt}
              onChange={(e) => data.onChangePrompt(id, e.target.value)}
              className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-violet-500"
              rows={3}
              placeholder="Describe your vision..."
            />
          </div>

          {/* Dimensions */}
          <div className="flex gap-2">
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-medium text-zinc-400">Width (Max: {config.maxWidth})</label>
              <input
                type="number"
                value={width}
                onChange={(e) => data.onChangeWidth(id, Math.min(config.maxWidth, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 outline-none focus:border-violet-500"
                min={64}
                max={config.maxWidth}
              />
            </div>
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-medium text-zinc-400">Height (Max: {config.maxHeight})</label>
              <input
                type="number"
                value={height}
                onChange={(e) => data.onChangeHeight(id, Math.min(config.maxHeight, Number(e.target.value)))}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-100 outline-none focus:border-violet-500"
                min={64}
                max={config.maxHeight}
              />
            </div>
          </div>

          {/* Inputs */}
          {config.inputs.map((input, idx) => (
            <div key={input.id} className="space-y-1 flex items-center justify-center relative">
              <Handle
                type="target"
                position={Position.Left}
                id={input.id}
                className="!h-4 !w-4 !bg-zinc-400 !border-2 !border-zinc-900 !-left-[26px] top-1/2 z-10"
              />
              <div className="flex flex-col w-full">
                <label className="text-xs font-medium text-zinc-400 mb-1">{input.label}</label>
                <div className="flex items-center gap-2 w-full">
                  <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-400 hover:border-zinc-500 hover:text-zinc-200 w-full transition-colors truncate text-ellipsis whitespace-nowrap overflow-hidden">
                    <Upload className="mr-2 h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {data.files[input.id] instanceof File 
                        ? (data.files[input.id] as File).name 
                        : typeof data.files[input.id] === 'string'
                          ? "Connected Output"
                          : "Upload or Connect"}
                    </span>
                    <input
                      type="file"
                      accept={input.type === "image" ? "image/*" : "video/*"}
                      className="hidden"
                      onChange={(e) => handleFileChange(e, input.id)}
                    />
                  </label>
                </div>
                {typeof data.files[input.id] === 'string' && input.type === 'image' && (
                  <div className="mt-1 h-12 w-full rounded border border-zinc-800 overflow-hidden bg-black">
                    <img src={data.files[input.id] as string} className="h-full w-full object-cover opacity-50" alt="Preview" />
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Action */}
          <button
            onClick={handleGenerate}
            disabled={isGeneratingNode || !data.prompt}
            className="w-full rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
          >
            {isGeneratingNode ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
            {isGeneratingNode ? "Generating..." : "Generate"}
          </button>

          {/* Output Preview */}
          {(status === "completed" && resultUrl) && (
            <div className="mt-auto min-h-[200px] flex-1 w-full relative">
              <Handle
                type="source"
                position={Position.Right}
                id="output"
                className="!h-5 !w-5 !bg-violet-500 !border-2 !border-zinc-900 !-right-[26px] top-1/2 -translate-y-1/2 z-50"
              />
              <div className="h-full w-full rounded-lg border border-zinc-800 bg-black flex items-center justify-center overflow-hidden">
                {config.output === "video" ? (
                  <video src={resultUrl} controls className="h-full w-full object-contain" autoPlay loop muted />
                ) : (
                  <img src={resultUrl} alt="Generated" className="h-full w-full object-contain" />
                )}
              </div>
            </div>
          )}

          {(status === "pending" || status === "processing") && (
            <div className="mt-auto p-4 rounded-lg border border-zinc-800 bg-black/50 space-y-2 shrink-0">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Progress</span>
                <span>{progress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-violet-500 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {status === "failed" && (
            <div className="mt-auto flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400 shrink-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Generation failed.
            </div>
          )}
          </div>

          {/* Resize Toggle Button */}
          <button
          onClick={(e) => {
            e.stopPropagation();
            setIsResizerVisible((prev) => !prev);
          }}
          className={`absolute bottom-2 right-2 p-1.5 rounded-md transition-colors z-50 ${isResizerVisible ? 'bg-violet-500 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'}`}
          title="Toggle Resize"
          >
          <Maximize2 className="h-3 w-3" />
          </button>
          </div>
          </div>
          );
          }

          export const GenerationNode = memo(GenerationNodeComponent);
