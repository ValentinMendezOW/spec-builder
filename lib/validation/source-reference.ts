import type { CanonicalProject, SourceReference } from "@/lib/schemas";

export function normalizeRequirementText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function validateSourceReference(
  project: Pick<CanonicalProject, "sources">,
  reference: SourceReference,
): string[] {
  const issues: string[] = [];
  const document = project.sources.find(
    (source) => source.documentId === reference.documentId,
  );
  if (!document) return [`Unknown source document ${reference.documentId}.`];
  const chunk = document.chunks.find(
    (candidate) => candidate.chunkId === reference.chunkId,
  );
  if (!chunk)
    return [
      `Unknown source chunk ${reference.chunkId} in ${reference.documentId}.`,
    ];
  if (!document.included)
    issues.push(`Source document ${reference.documentId} is excluded.`);
  if (chunk.documentId !== document.documentId)
    issues.push(`Chunk ${chunk.chunkId} belongs to a different document.`);
  if (
    reference.pageNumber !== null &&
    reference.pageNumber !== chunk.pageNumber
  ) {
    issues.push(
      `Page ${reference.pageNumber} is not recorded for chunk ${reference.chunkId}.`,
    );
  }
  if (reference.sourceAuthority !== document.authority) {
    issues.push(
      `Authority for ${reference.documentId} does not match the stored source.`,
    );
  }
  const evidence = normalizeRequirementText(reference.shortEvidenceSnippet);
  const sourceText = normalizeRequirementText(chunk.text);
  if (!evidence || !sourceText.includes(evidence)) {
    issues.push(
      `Evidence snippet is not present in chunk ${reference.chunkId}.`,
    );
  }
  return issues;
}
