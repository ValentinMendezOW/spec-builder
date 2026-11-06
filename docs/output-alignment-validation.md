# Analysis output and presentation alignment

Date: 2026-11-05. Private reference documents and illustrative files remain outside Git.

## Delivered

- Numbered Analysis Document chapters, document-control tables and functional use-case records in both DOCX and PDF, composed from one canonical content stream.
- An in-app, read-only chapter preview using the same stored version as the downloads. Interface language and document language remain independent.
- Prepared Alta Digital PyME examples whose use cases reflect their existing synthetic sources. New examples are drafts; no approval is manufactured. Existing saved projects and historical fixtures are not rewritten.
- Explicit download labels and an output-first presentation guide. The editable BRD, section scores and evidence remain available.

The GO/DEEP documents informed the information structure; this is not a claim of official-template certification. The output remains additional to the BRD and technical annex. Source citations and recorded human text retain their original language.

## Validation

- Final `pnpm verify` passed: lint, strict TypeScript, 727 tests across 69 files, 10 deterministic evaluation cases and the production build. Database tests used a separate seeded SQLite database and one test worker.
- The full production browser suite passed 89 cases and identified two stale presentation assertions expecting three conflicts. The aligned example correctly has two: the lifecycle and channel decisions. The assertions now verify those exact requirement IDs and both source references on the operations requirement. The final focused production run passed all eight presentation, preview and Analysis Document download cases; lint and typecheck passed again. No application code changed after the full-suite build.
- Checks cover deterministic DOCX/PDF equivalence, real downloads, exact-version approval, source fidelity, both interface languages, independent document language, preview accessibility and new-version regeneration.
- The complete prepared-example route was checked in EN/ES: new version, readiness, explicit answers, generation, review, revision, explicit approval and both downloads. Missing attestation and stale-version approval are rejected; exports do not mutate the project or call a model.
- Final illustrative files were regenerated from unapproved prepared examples with the production composers. The English DOCX renders to 19 pages and its PDF to 21; Spanish renders to 20 and 22 respectively. The formats preserve the same canonical content, including the two literal operations references. Rendered pages were inspected, and the 39 Word-rendered pages had no body/footer intersections.

The final browser check initially caught an unsupported requirement inherited from the generic training fixture. New prepared examples now use the already-documented AT-04 operations requirement under the same ID. Both literal source passages are required; missing or ambiguous support stays uncited/inferred. The optional reminder remains a separate open question. Generic fixtures and saved historical projects are unchanged. The approval event also retains its request correlation ID.

## Deployment and rollback

The preceding main commit is `5f3a315b1b9a909e19c9258f6701261152e5d10b`. Deploy this output-alignment commit manually. Redeploying the preceding commit rolls back code without resetting the persistent disk. No schema migration is included. Open a fresh prepared example to see the revised synthetic content; older projects retain their stored content.

Presentation mode changes navigation, not approval. The illustrative files supplied alongside the private walkthrough are visibly unapproved drafts. Downloading from the application still requires the reviewer to approve the exact version.
