# Navigation selection and agent translation controls

The five-stage progress component previously highlighted the project's calculated current stage, even after a different stage was selected. It now highlights the stage being inspected with the existing BBVA action and information tokens. The persisted workflow's stage statuses, completion indicators, next action and approval/export restrictions still come from the server projection.

The optional `stage` URL parameter retains selection on reload, including the distinct Quality and Human approval choices that share a view. Selecting Drafting before a document exists still opens its existing readiness prerequisites. Sidebar navigation follows the selected view; creating a new version returns to definition through the existing workflow. Navigation runs no generation or approval operation.

Agent display translations now distinguish the interface language, translation target and original content language. When the original already matches the target, the redundant translation action and original marker are omitted. Foreign-language text still supports an explicitly requested, labelled translation and access to its unchanged original. Changing interface language does not alter canonical content, sources, human answers or approved documents.

Older agent records do not carry a dedicated content-language field. The display component first recognizes exact authored fixture pairs, then conservatively checks English/Spanish prose markers without using the project's output-language preference. Quoted spans and code are excluded from this display hint. Mixed or uncertain text retains the translation option; this is not a comprehensive language detector. An explicit content-language hint is also supported when it is known by the caller. No model call is added for language identification.

Regression coverage includes all five stage selections in EN/ES, reload, drafting prerequisites, shared-view approval selection, unchanged server progress and blocked exports, same-language button visibility, independent interface/target settings, EN/ES switching, cached explicit translations and access to original text.

Validation on 4 November 2026: `pnpm verify` passed (lint, strict TypeScript, 640 tests, 10 deterministic evaluations and production build). `pnpm test:e2e` against the production build passed all 68 scenarios. Provider calls were disabled; the display-translation browser test used a bounded mock response. The existing desktop/mobile and four analysis-export language combinations also passed.

## Compact workflow header (November 2026)

The visible header now contains one progress bar and one next action. The server's workspace projection counts the completed stages out of five: discovery, drafting, quality, human approval, and export preparation. Each completed stage contributes one fifth; model calls never animate or estimate this value. A ready-to-draft project is at 20%, an existing draft with pending review at 40%, and a correctly approved version with files still to prepare at 80%. A valid, current-cycle export preparation event is needed for 100%. Revisiting screens does not change these values. A new version begins a new discovery cycle while retaining previous decisions and document versions.

Stage navigation, the selected-view highlight, completeness counts and detailed blockers are inside **Stages, completeness and pending items**. The short header identifies the actual saved stage even when a different screen is being inspected. Running operations and failures have short status messages; failures preserve saved progress. The existing next-action policy still routes human decisions to their review screen rather than taking the decision.

After exact-version human approval, **Prepare approved export files** invokes the existing server export workflow and generates the canonical package before recording completion. This means that files were successfully prepared, not that a user downloaded or read them. Individual download requests remain read-only and retain the same exact-version approval checks. The presentation guide remains available alongside this compact header.

The SDLC process tab and its now-unused UI code were removed. Internal source material and the reference notes in `docs/sdlc-process-map.md` remain available; they are not exposed as a second product workflow.
