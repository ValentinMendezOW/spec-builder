import { z } from "zod";
import { ClarificationSuggestionSchema } from "@/lib/schemas/canonical";

// Private provider wire contract. Public suggestions retain canonical sourceReferences.
export const ClarificationEvidenceSuggestionSchema =
  ClarificationSuggestionSchema.omit({
    sourceReferences: true,
  }).extend({ referenceHandles: z.array(z.string().min(1).max(32)).max(12) });
