/**
 * Zod Validation Schema – Generate Image Request
 *
 * Validates that the incoming prompt is a non-empty string
 * within a reasonable length bound.
 */
import { z } from "zod";

export const generateImageSchema = z.object({
  prompt: z
    .string()
    .min(1, "Prompt is required")
    .max(2000, "Prompt must be 2000 characters or fewer"),
});

/** Inferred TypeScript type from the Zod schema */
export type GenerateImageInput = z.infer<typeof generateImageSchema>;
