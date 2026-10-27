/** Presentation only: never use this for stored content, IDs or citation lookup. */
export function displayMetadata(value: string): string {
  return value.replace(/\s*·\s*/g, " / ");
}
