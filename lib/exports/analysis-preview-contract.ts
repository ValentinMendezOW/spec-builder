import { z } from "zod";

/** Read-only projection contract; no workflow, approval or source mutation. */
export const AnalysisPreviewSchema = z.object({
  title: z.string(),
  language: z.enum(["English", "Spanish"]),
  projectId: z.string(),
  documentId: z.string(),
  version: z.string(),
  updatedAt: z.string(),
  blocks: z.array(
    z.object({
      kind: z.enum([
        "title",
        "heading",
        "subheading",
        "paragraph",
        "quote",
        "record",
      ]),
      text: z.string(),
      rows: z
        .array(z.object({ label: z.string(), value: z.string() }))
        .optional(),
    }),
  ),
});
