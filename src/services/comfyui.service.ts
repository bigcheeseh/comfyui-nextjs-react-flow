/**
 * ComfyUI Service
 *
 * Integrates with a real ComfyUI instance using comfy-ui-client.
 * It uses a workflow provided from outside (via request or environment variable).
 */
import { createAdminSupabaseClient } from "@/lib/supabase/server";
import { ComfyUIClient, Prompt } from "comfy-ui-client";
import { randomUUID } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import workflowJSON from "../app/workflows/z_image_api.json"
import { GenerationType } from "@/lib/types/asset";

export type COMFY_UI_WORKFLOW_TYPE = typeof workflowJSON
// Simple in-memory cache for buffers (for demo/development purposes)
// We use 'global' to ensure the cache survives HMR/reloads in development.
const globalWithCache = global as typeof globalThis & {
  mockBufferCache?: Map<string, string>;
};

if (!globalWithCache.mockBufferCache) {
  globalWithCache.mockBufferCache = new Map();
}
const mockBufferCache = globalWithCache.mockBufferCache;

/**
 * Retrieves a buffer from the cache.
 */
export function getMockBuffer(assetId: string): string | undefined {
  return mockBufferCache.get(assetId);
}

const COMFYUI_URL = process.env.COMFYUI_URL || "127.0.0.1:8188";

/**
 * Generates an image using ComfyUI.
 */
export async function generateWithComfyUI(
  assetId: string,
  prompt: string,
  width: number,
  height: number,
  externalWorkflow?: GenerationType,
  files: File[] = []
): Promise<void> {
  const supabase = createAdminSupabaseClient();
  const clientId = randomUUID();
  const client = new ComfyUIClient(COMFYUI_URL, clientId);

  try {
    // 1. Get workflow
    let workflow;

    switch (externalWorkflow) {
      case 'text-to-image':
        workflow = workflowJSON
        break;
      default:
        workflow = workflowJSON
        break;
    }
    if (!workflow && process.env.COMFYUI_WORKFLOW) {
      try {
        workflow = JSON.parse(process.env.COMFYUI_WORKFLOW);
      } catch (e) {
        console.error("[ComfyUI] Failed to parse COMFYUI_WORKFLOW env var", e);
      }
    }

    // Default to the workflow file if nothing else is provided
    if (!workflow) {
      try {
        const workflowPath = path.join(process.cwd(), "src/app/workflows/z_image_api.json");
        const workflowData = await readFile(workflowPath, "utf-8");
        workflow = JSON.parse(workflowData);
      } catch (e) {
        console.error("[ComfyUI] Failed to load default workflow", e);
      }
    }

    if (!workflow) {
      throw new Error("No ComfyUI workflow provided (missing in request, COMFYUI_WORKFLOW env var, and default file)");
    }

    // 1.5 Upload files if any
    const uploadedFilenames: string[] = [];
    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("image", file);
        formData.append("overwrite", "true");

        const uploadRes = await fetch(`http://${COMFYUI_URL}/upload/image`, {
          method: "POST",
          body: formData,
        });
        
        if (uploadRes.ok) {
          const result = await uploadRes.json();
          uploadedFilenames.push(result.name);
          console.log(`[ComfyUI] Uploaded file to ComfyUI: ${result.name}`);
        } else {
          console.error(`[ComfyUI] Failed to upload file: ${uploadRes.statusText}`);
        }
      } catch (err) {
        console.error(`[ComfyUI] Error uploading file:`, err);
      }
    }

    // 2. Inject prompt into workflow
    // If we had image inputs, we would inject uploadedFilenames here as well
    injectInputs(workflow, prompt, width, height, uploadedFilenames);

    // 3. Connect to ComfyUI
    await client.connect();

    // 4. Update status to processing
    await supabase
      .from("assets")
      .update({
        status: "processing",
        progress: 10,
        updated_at: new Date().toISOString(),
      })
      .eq("id", assetId);

    // 5. Execute workflow and listen for progress
    const images = await client.getImages(workflow as Prompt);

    // 6. Process results
    // getImages returns an object where keys are node IDs and values are arrays of image data (Buffers)
    let outputBuffer: Blob | null = null;
    for (const nodeId in images) {
      const nodeImages = images[nodeId];
      if (nodeImages && nodeImages.length > 0) {
        outputBuffer = nodeImages[0]?.blob;
        break;
      }
    }

    if (!outputBuffer) {
      throw new Error("ComfyUI finished but no images were returned");
    }

    // 7. Store in cache and update DB
    const arrayBuffer = await outputBuffer.arrayBuffer();
    const base64Buffer = Buffer.from(arrayBuffer).toString("base64");
    mockBufferCache.set(assetId, base64Buffer);

    await supabase
      .from("assets")
      .update({
        status: "completed",
        progress: 100,
        updated_at: new Date().toISOString(),
      })
      .eq("id", assetId);

    console.log(`[ComfyUI] Successfully generated image for asset ${assetId}`);

  } catch (error) {
    console.error(`[ComfyUI] Error generating image for ${assetId}:`, error);

    await supabase
      .from("assets")
      .update({
        status: "failed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", assetId);
  } finally {
    try {
      await client.disconnect();
    } catch (e) {
      // Ignore disconnect errors
    }
  }
}

/**
 * Simple helper to inject prompt and dimensions into a ComfyUI workflow JSON.
 * It specifically targets the node with _meta.title === "user_prompt" and "user_latent_image".
 */
function injectInputs(workflow: COMFY_UI_WORKFLOW_TYPE, prompt: string, width: number, height: number, uploadedFilenames?: string[]) {
  let promptInjected = false;
  let dimensionsInjected = false;

  for (const nodeId in workflow) {
    const node = workflow[nodeId as keyof COMFY_UI_WORKFLOW_TYPE];

    // Look for the specific node title "user_prompt"
    if (node._meta?.title === "user_prompt") {
      if (node.inputs && 'text' in node.inputs) {
        node.inputs.text = prompt;
        promptInjected = true;
      }
    }
    
    // Look for the latent image node to inject dimensions
    if (node._meta?.title === "user_latent_image") {
      if (node.inputs && 'width' in node.inputs && 'height' in node.inputs) {
        node.inputs.width = width;
        node.inputs.height = height;
        dimensionsInjected = true;
      }
    }
    
    // Example: If we had a node for user_image, we'd inject the first uploaded filename
    // if (node._meta?.title === "user_image" && uploadedFilenames?.length) {
    //   node.inputs.image = uploadedFilenames[0];
    // }
  }

  if (!promptInjected) {
    console.warn("[ComfyUI] Could not find a node with _meta.title === 'user_prompt' to inject prompt into. Using workflow as is.");
  }
  if (!dimensionsInjected) {
    console.warn("[ComfyUI] Could not find a node with _meta.title === 'user_latent_image' to inject dimensions into.");
  }
}