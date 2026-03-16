import { z } from "zod";

/**
 * Zod schema for the image/video generation request.
 * Validates the input prompt and optional generation parameters.
 */
export const generateImageSchema = z.object({
  prompt: z.string().min(1, "Prompt is required"),
  type: z.enum(["image", "video"]).optional().default("image"),
  generation_type: z
    .enum(["text-to-image", "edit-image", "text-to-video", "image-to-video", "continue-video", "digital-illustration"])
    .optional()
    .default("text-to-image"),
});

export type GenerateImageSchema = z.infer<typeof generateImageSchema>;
