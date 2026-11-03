/** Download names are English; stored historical source names are left intact. */
export const demoMarkdownSourceRenames = {
  "alta-digital-pyme-reference-brd.md":
    "sme-digital-onboarding-reference-brd.md",
  "alta-digital-pyme-quality-guide.md":
    "sme-digital-onboarding-quality-guide.md",
  "alta-digital-pyme-domain-glossary.md":
    "sme-digital-onboarding-domain-glossary.md",
  "alta-digital-pyme-control-references.md":
    "sme-digital-onboarding-control-references.md",
} as const;

export function currentDemoSourceFilename(filename: string): string {
  return Object.hasOwn(demoMarkdownSourceRenames, filename)
    ? demoMarkdownSourceRenames[
        filename as keyof typeof demoMarkdownSourceRenames
      ]
    : filename;
}
