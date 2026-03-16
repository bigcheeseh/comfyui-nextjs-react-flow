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
import { GenerationType } from "@/lib/types/asset";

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

  console.log({ files })
  try {
    let workflow;

    // Load workflow based on generationType
    try {
      let fileName = "z_image_api.json";
      if (externalWorkflow === "edit-image") {
        fileName = "qwen_image_edit_api.json";
      } else if (externalWorkflow === "digital-illustration") {
        fileName = "flux_digital_illustration_api.json";
      }

      const workflowPath = path.join(process.cwd(), "src/app/workflows", fileName);
      const workflowData = await readFile(workflowPath, "utf-8");
      workflow = JSON.parse(workflowData);
    } catch (e) {
      console.error("[ComfyUI] Failed to load default workflow", e);
    }

    if (!workflow && process.env.COMFYUI_WORKFLOW) {
      try {
        workflow = JSON.parse(process.env.COMFYUI_WORKFLOW);
      } catch (e) {
        console.error("[ComfyUI] Failed to parse COMFYUI_WORKFLOW env var", e);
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

    console.log({ prompt, externalWorkflow, workflow})
    // 2. Inject prompt into workflow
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
 * It specifically targets the node with _meta.title === "user_prompt" and "user_latent_image",
 * and maps uploaded images to "user_image_X" nodes.
 */
function injectInputs(workflow: Record<string, any>, prompt: string, width: number, height: number, uploadedFilenames?: string[]) {
  let promptInjected = false;
  let dimensionsInjected = false;
  const imageNodes: { id: string; node: any; index: number }[] = [];

  for (const nodeId in workflow) {
    const node = workflow[nodeId];

    // Look for the specific node title "user_prompt"
    if (node._meta?.title === "user_prompt") {
      if (node.inputs && 'text' in node.inputs) {
        node.inputs.text = prompt;
        promptInjected = true;
      }
    }
    
    // Look for the latent image node to inject dimensions
    if (node._meta?.title === "user_latent_image" || node._meta?.title === "user_latent_image_sizes") {
      if (node.inputs && 'width' in node.inputs && 'height' in node.inputs) {
        node.inputs.width = width;
        node.inputs.height = height;
        dimensionsInjected = true;
      }
    }

    // Collect user image nodes
    if (node._meta?.title?.startsWith("user_image_")) {
      const indexStr = node._meta.title.replace("user_image_", "");
      const index = parseInt(indexStr) || 1;
      imageNodes.push({ id: nodeId, node, index });
    }
  }

  // Handle uploaded images
  if (imageNodes.length > 0) {
    imageNodes.sort((a, b) => a.index - b.index || parseInt(a.id) - parseInt(b.id));
    const files = uploadedFilenames || [];
    const nodesToDelete = new Set<string>();

    for (let i = 0; i < imageNodes.length; i++) {
      if (i < files.length) {
        imageNodes[i].node.inputs.image = files[i];
      } else {
        nodesToDelete.add(imageNodes[i].id);
        delete workflow[imageNodes[i].id];
      }
    }

    // Remove references to deleted nodes from other nodes
    if (nodesToDelete.size > 0) {
      for (const nodeId in workflow) {
        const node = workflow[nodeId];
        if (node.inputs) {
          for (const inputKey in node.inputs) {
            const val = node.inputs[inputKey];
            if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'string' && nodesToDelete.has(val[0])) {
              // Delete the input property to leave it disconnected
              delete node.inputs[inputKey];
            }
          }
        }
      }
    }
  }

  if (!promptInjected) {
    console.warn("[ComfyUI] Could not find a node with _meta.title === 'user_prompt' to inject prompt into.");
  }
  if (!dimensionsInjected) {
    console.warn("[ComfyUI] Could not find a node with _meta.title === 'user_latent_image' to inject dimensions into.");
  }
}