import { z } from "zod";
import {
  DecisionSchema,
  DependencySchema,
  ObjectiveSchema,
  PRDDocumentSchema,
  PRDSectionSchema,
  RequirementSchema,
  UserJourneySchema,
} from "@/lib/schemas/canonical";

export const AuthoredArtifactKindSchema = z.enum([
  "sections",
  "objectives",
  "userJourneys",
  "requirements",
  "dependencies",
  "decisions",
]);

// One binding table keeps the evidence enum from being repeated six times.
// Citation metadata and document approval remain application-owned.
export const AuthoredEvidenceBindingSchema = z
  .object({
    artifactKind: AuthoredArtifactKindSchema,
    artifactIndex: z.number().int().nonnegative(),
    referenceHandles: z.array(z.string().min(1).max(32)).max(12),
  })
  .strict();

export const AuthoredEvidenceDocumentSchema = PRDDocumentSchema.omit({
  changeLog: true,
  sourceAppendix: true,
  approval: true,
}).extend({
  sections: z.array(PRDSectionSchema.omit({ sourceReferences: true })).min(1),
  objectives: z.array(ObjectiveSchema.omit({ sourceReferences: true })),
  userJourneys: z.array(UserJourneySchema.omit({ sourceReferences: true })),
  requirements: z
    .array(RequirementSchema.omit({ sourceReferences: true }))
    .min(8)
    .max(12),
  dependencies: z.array(DependencySchema.omit({ sourceReferences: true })),
  decisions: z.array(DecisionSchema.omit({ sourceReferences: true })),
  evidenceBindings: z.array(AuthoredEvidenceBindingSchema).max(300),
});

export type AuthoredEvidenceDocument = z.infer<
  typeof AuthoredEvidenceDocumentSchema
>;
export type AuthoredArtifactKind = z.infer<typeof AuthoredArtifactKindSchema>;

const selection = {
  referenceHandles: z.array(z.string().min(1).max(32)).max(12),
};
/** V5 makes every artifact's evidence selection mandatory at the schema boundary. */
export const AuthoredEvidenceLeafDocumentSchema = PRDDocumentSchema.omit({
  changeLog: true,
  sourceAppendix: true,
  approval: true,
})
  .extend({
    sections: z
      .array(
        PRDSectionSchema.omit({ sourceReferences: true }).extend(selection),
      )
      .min(1),
    objectives: z.array(
      ObjectiveSchema.omit({ sourceReferences: true }).extend(selection),
    ),
    userJourneys: z.array(
      UserJourneySchema.omit({ sourceReferences: true }).extend(selection),
    ),
    requirements: z
      .array(
        RequirementSchema.omit({ sourceReferences: true }).extend(selection),
      )
      .min(8)
      .max(12),
    dependencies: z.array(
      DependencySchema.omit({ sourceReferences: true }).extend(selection),
    ),
    decisions: z.array(
      DecisionSchema.omit({ sourceReferences: true }).extend(selection),
    ),
  })
  .strict();
export type AuthoredEvidenceLeafDocument = z.infer<
  typeof AuthoredEvidenceLeafDocumentSchema
>;
