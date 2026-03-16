"use client";

import { useCallback, useState, useRef, DragEvent, useEffect } from "react";
import {
  ReactFlow,
  Controls,
  Background,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  Node,
  Edge,
  NodeChange,
  EdgeChange,
  Connection,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GenerationNode, NodeType } from "@/components/nodes/GenerationNode";
import Link from "next/link";
import { Sparkles, LayoutDashboard, Globe, LogOut, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useGenerationTracker } from "@/providers/generation-provider";

import CustomEdge from "@/components/edges/CustomEdge";

const nodeTypes = {
  generationNode: GenerationNode,
};

const edgeTypes = {
  custom: CustomEdge,
};

let id = 0;
const getId = () => `dndnode_${id++}`;

function DnDFlow() {
  const router = useRouter();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const { screenToFlowPosition, getNodes, getEdges } = useReactFlow();
  const { trackGeneration } = useGenerationTracker();

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => setNodes((nds) => applyNodeChanges(changes, nds)),
    []
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    []
  );

  const onEdgesDelete = useCallback(
    (edgesToDelete: Edge[]) => {
      setNodes((nds) => nds.map((node) => {
        const updatedFiles = { ...(node.data as any).files };
        let changed = false;
        edgesToDelete.forEach(edge => {
          if (edge.target === node.id && edge.targetHandle && typeof updatedFiles[edge.targetHandle] === 'string') {
            delete updatedFiles[edge.targetHandle];
            changed = true;
          }
        });
        return changed ? { ...node, data: { ...node.data, files: updatedFiles } } : node;
      }));
    },
    []
  );

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) => addEdge({ ...params, type: 'custom' }, eds));
      
      // If source has resultUrl, set it to target input
      setNodes((nds) => {
        const sourceNode = nds.find(n => n.id === params.source);
        if (sourceNode?.data.resultUrl && params.targetHandle) {
          return nds.map((n) => {
            if (n.id === params.target) {
              return {
                ...n,
                data: {
                  ...n.data,
                  files: { ...(n.data as any).files, [params.targetHandle!]: sourceNode.data.resultUrl }
                }
              };
            }
            return n;
          });
        }
        return nds;
      });
    },
    []
  );

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData("application/reactflow");
      if (typeof type === "undefined" || !type) {
        return;
      }

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const newNode: Node = {
        id: getId(),
        type: "generationNode",
        position,
        data: {
          nodeType: type as NodeType,
          prompt: "",
          files: {},
          width: 0, // Will fallback to default in component
          height: 0,
          onChangePrompt: (nodeId: string, prompt: string) => {
            setNodes((nds) =>
              nds.map((node) => {
                if (node.id === nodeId) {
                  return { ...node, data: { ...node.data, prompt } };
                }
                return node;
              })
            );
          },
          onChangeWidth: (nodeId: string, width: number) => {
            setNodes((nds) =>
              nds.map((node) => {
                if (node.id === nodeId) {
                  return { ...node, data: { ...node.data, width } };
                }
                return node;
              })
            );
          },
          onChangeHeight: (nodeId: string, height: number) => {
            setNodes((nds) =>
              nds.map((node) => {
                if (node.id === nodeId) {
                  return { ...node, data: { ...node.data, height } };
                }
                return node;
              })
            );
          },
          onComplete: (nodeId: string, resultUrl: string) => {
            setNodes((nds) => {
              const updatedNodes = nds.map((node) => {
                if (node.id === nodeId) {
                  return { ...node, data: { ...node.data, resultUrl, status: "completed" } };
                }
                return node;
              });
              
              const currentEdges = getEdges();
              const targetEdges = currentEdges.filter(e => e.source === nodeId);
              return updatedNodes.map(node => {
                const targetEdge = targetEdges.find(e => e.target === node.id);
                if (targetEdge && targetEdge.targetHandle) {
                   return {
                     ...node,
                     data: {
                       ...node.data,
                       files: { ...(node.data as any).files, [targetEdge.targetHandle]: resultUrl }
                     }
                   }
                }
                return node;
              });
            });
          },
          onUploadFile: (nodeId: string, handleId: string, file: File | string) => {
            setNodes((nds) =>
              nds.map((node) => {
                if (node.id === nodeId) {
                  return {
                    ...node,
                    data: {
                      ...node.data,
                      files: { ...(node.data as unknown as Record<string, unknown>).files as Record<string, File | string>, [handleId]: file },
                    },
                  };
                }
                return node;
              })
            );
          },
          onGenerate: async (nodeId: string, prompt: string, width: number, height: number, uploadedFiles: File[]) => {
            // The uploadedFiles passed from the component are just the ones manually uploaded in that node.
            // But we have both manual and connected files in node.data.files.
            
            setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, status: "pending" } } : n)));
            
            try {
              const currentNodes = getNodes();
              const currentNode = currentNodes.find(n => n.id === nodeId);
              const allFiles: File[] = [];
              
              if (currentNode) {
                const filesMap = (currentNode.data as any).files as Record<string, File | string>;
                for (const key in filesMap) {
                  const val = filesMap[key];
                  if (val instanceof File) {
                    allFiles.push(val);
                  } else if (typeof val === 'string') {
                    // It's a connected URL, fetch it and convert to File
                    try {
                      const res = await fetch(val);
                      const blob = await res.blob();
                      const ext = blob.type.includes("video") ? "mp4" : "png";
                      const file = new File([blob], `input_${key}.${ext}`, { type: blob.type });
                      allFiles.push(file);
                    } catch (e) {
                      console.error("Failed to fetch connected file", e);
                    }
                  }
                }
              }

              const formData = new FormData();
              formData.append("prompt", prompt);
              formData.append("generation_type", type);
              formData.append("width", width.toString());
              formData.append("height", height.toString());
              
              allFiles.forEach((file, idx) => {
                formData.append(`file_${idx}`, file);
              });

              const res = await fetch("/api/generate/image", {
                method: "POST",
                body: formData,
              });

              if (!res.ok) {
                const errorData = await res.json().catch(() => null);
                console.error("Server returned an error:", res.status, res.statusText, errorData);
                throw new Error(errorData?.error || "Failed to generate");
              }

              const data = await res.json();
              if (data.asset_id) {
                trackGeneration(data.asset_id);
                setNodes((nds) =>
                  nds.map((n) =>
                    n.id === nodeId ? { ...n, data: { ...n.data, assetId: data.asset_id } } : n
                  )
                );
              }
            } catch (err) {
              console.error(err);
              setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, status: "failed" } } : n)));
            }
          },
        },
      };

      setNodes((nds) => nds.concat(newNode));
    },
    [screenToFlowPosition, edges, nodes, trackGeneration]
  );

  const onDragStart = (event: DragEvent, nodeType: string) => {
    event.dataTransfer.setData("application/reactflow", nodeType);
    event.dataTransfer.effectAllowed = "move";
  };

  async function handleSignOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/auth/sign-in");
    router.refresh();
  }

  return (
    <div className="flex h-screen w-full flex-col bg-zinc-950 text-zinc-100">
      {/* Navigation */}
      <nav className="z-10 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-sm">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-5 w-5 text-violet-400" />
              GenAI Studio
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/dashboard" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-300 transition-colors">
                <LayoutDashboard className="h-3.5 w-3.5" />
                My Assets
              </Link>
              <Link href="/gallery" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-300 transition-colors">
                <Globe className="h-3.5 w-3.5" />
                Public Gallery
              </Link>
            </div>
          </div>
          <button onClick={handleSignOut} className="flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-300">
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </nav>

      {/* Main Workspace */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-64 border-r border-zinc-800 bg-zinc-900/50 p-4 flex flex-col gap-4 overflow-y-auto">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Nodes</div>
          
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-violet-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "text-to-image")} draggable
          >
            <span>Text to Image</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-indigo-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "edit-image")} draggable
          >
            <span>Edit Image</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-purple-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "text-to-video")} draggable
          >
            <span>Text to Video</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-fuchsia-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "image-to-video")} draggable
          >
            <span>Image to Video</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-pink-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "continue-video")} draggable
          >
            <span>Continue Video</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          <div 
            className="cursor-grab rounded-lg border border-zinc-700 bg-zinc-800/50 p-3 text-sm transition-colors hover:border-yellow-500/50 hover:bg-zinc-800 flex items-center justify-between"
            onDragStart={(e) => onDragStart(e, "digital-illustration")} draggable
          >
            <span>Digital Illustration</span> <ArrowRight className="h-4 w-4 text-zinc-500" />
          </div>
          
          <div className="mt-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-xs text-zinc-400">
            <p>Drag nodes to the canvas to create a workflow. Connect outputs to inputs to chain generations.</p>
            <p className="mt-2 text-zinc-500">Select an edge or node and press Backspace to delete it, or use the X button.</p>
          </div>
        </aside>

        {/* Canvas */}
        <div className="flex-1" ref={reactFlowWrapper}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onEdgesDelete={onEdgesDelete}
            onConnect={onConnect}
            onDrop={onDrop}
            onDragOver={onDragOver}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            deleteKeyCode={["Backspace", "Delete"]}
            fitView
            className="bg-zinc-950"
            colorMode="dark"
          >
            <Background gap={16} color="#27272a" />
            <Controls className="bg-zinc-900 border-zinc-800 text-zinc-300 fill-zinc-300" />
          </ReactFlow>
        </div>
      </div>
    </div>
  );
}

export default function GenerateImagePage() {
  return (
    <ReactFlowProvider>
      <DnDFlow />
    </ReactFlowProvider>
  );
}
