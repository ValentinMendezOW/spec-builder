# Ideation and functional analysis

## Scope and process fit

Spec Builder primarily supports functional requirements evaluation and also helps a stakeholder shape an initial idea. The two interface phases are **Ideation & definition** and **Requirements generation & review**. They organize existing application screens; they are not a replacement for the bank's seven SDLC steps, a GO/DEEP classifier, an architecture decision, or a new approval process.

The November 2026 reference review distinguished three Analysis Documents (one GO, two DEEP) from solution designs, process guides, interview transcripts, a glossary and five testing strategy workbooks. The interview/process synthesis and original files remain in the user's local `Reference Files/BBVA-20261103` folder, outside this repository. Real project content is not copied into fixtures, public assets or prompts. The detailed synthesis includes page, slide, interview paragraph and spreadsheet cell references. The testing workbooks inform the downstream handover; they do not introduce test execution or C204/Xray integration.

The examples contain unanswered questions and inconsistent scope statements. Their structure informs this implementation, but neither their content nor this generated export is represented as a validated official bank template. Discussions of evaluation weights in interviews do not change the application's current scoring rules.

## Interface and saved context

The existing six-step setup retains its strict onboarding draft schema, optimistic revisions and saved draft API. Problem evidence, intended outcomes, users, scope, exclusions, known rules/dependencies, participants, sources and the quality guide stay in existing fields. An explicit pending-note action records uncertainty in those fields. It does not answer discovery questions or assert that a rule is confirmed. Pending notes identify their effect and the registered owner and link back to the original field. Discovery and stakeholder contributions retain their existing editors and approval semantics.

The phase summary derives the current phase from the persisted workflow and whether a current document exists. The selected screen is presented independently. `READY_TO_GENERATE` is ready to draft, not generated or approved. Generation/failure indicators, document completeness and requirement evidence measures do not grant approval. Starting a new version keeps archived evidence and documents and returns the current cycle to definition. Navigation does not run an agent.

Readiness retains its existing generation action and `approveDecisionAndContinue`. The generation controls are visually separated from definition work. Exceptional drafting authorization does not close blockers, approve the document or enable exports. Recorded question/participant/source links use existing evidence and contribution destinations. A person is named only when explicitly linked; a matching role is not evidence of participation.

The existing Quality Guide component continues to expose at most three deterministically prioritized actions, current findings and actual scoring contributions. Provisional checks remain distinct from a recorded review of the current version. No score gain or time saving is forecast.

## Independent language preferences

The persistent header selector changes interface text and the language of new agent explanations. It does not change `metadata.outputLanguage`. Setup, the current-cycle document preference and the new-version dialog explicitly control document output language. Existing document content, source quotations, human input and historical records are preserved.

Before a document exists, changing its output preference uses the existing validated `SET_DOCUMENT_LANGUAGE` action. Once a document exists, a language change uses the existing new-version flow and review process. The saved document's canonical language controls export templates even when the current interface or next-version preference differs. No model call is added to translate an export. Existing authoring language validation and provider prompts are unchanged.

## Analysis Document downloads

`analysis-docx` and `analysis-pdf` are available in both BRD and PRD product scopes. The export catalogue renders and searches the same translated title, description, category and format. Spanish displays **Documento de Análisis**; English displays **Analysis Document**. Download names use the existing safe project basename and `-analysis-document.docx` or `.pdf`.

One deterministic block model in `lib/exports/analysis-document.ts` supplies both renderers. It consolidates current project/version identity, objectives, scope, actors/journeys, requirements, evidence, questions, human contributions/decisions, assumptions, dependencies, risks and quality findings. Missing information is explicit. Archived intake cycles are never merged into the current document. Stored passages and citations keep their literal language; template labels use the canonical document language.

For a client presentation, this can be described as an **enhanced Analysis Document**: the enhancement is the consolidation of functional requirements with exact evidence, human decisions, unresolved questions, quality findings and the source version's approval record. It is an additional output alongside the existing BRD/PRD, traceability, quality and audit exports. It is not a claim of measured quality improvement, complete impact analysis or compliance with an officially validated bank template.

Both route kinds pass through `generateCanonicalExports` and the existing exact-version export approval check. They do not mutate the project, write audit events or invoke a provider. Invalidated approval cannot authorize a download. Normal format-specific downloads avoid creating unrelated PDF files.

The four Markdown files in the downloadable synthetic source pack now use the English `sme-digital-onboarding-` prefix. Historical download URLs redirect to the renamed files, and loading the source pack recognizes old filenames already stored in a project instead of importing duplicates. Stored source records, document names, literal citations and uploaded customer filenames are not rewritten.

### PDF deployment decision

The application previously had DOCX generation and PDF parsing but no PDF generator. The requested real downloadable PDF therefore adds pinned `pdf-lib` and `@pdf-lib/fontkit`, small server-only JavaScript capabilities rather than a new service or browser dependency. Licensed Liberation Sans regular/bold font assets are included with their license and traced into deployment output. The current Node/Alpine deployment needs no native font renderer or browser. See [PDF-LIB font embedding documentation](https://pdf-lib.js.org/docs/api/classes/pdfdocument#embedfont).

PDF text is wrapped by actual font widths and paginated. Unsupported glyphs fail explicitly and suggest DOCX instead of silently dropping original characters. DOCX retains its full original text. This is not a claim of support for every script or emoji.

## Validation

Focused tests cover persisted setup, pending context, current/selected phases, failures, navigation without writes, known participant links, independent UI/document languages, visible-title search, deterministic export parity, real PDF/DOCX decoding, invalidated approval, safe names, response headers, and absence of export mutations/model calls. The release check is `pnpm verify`, followed by `pnpm test:e2e` against the production build. Desktop and mobile screenshots and English/Spanish document renders are checked before release. See the release entry in `workshop-feedback.md` for executed results.
