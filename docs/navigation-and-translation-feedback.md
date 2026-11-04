# Navigation selection and agent translation controls

The five-stage progress component previously highlighted the project's calculated current stage, even after a different stage was selected. It now highlights the stage being inspected with the existing BBVA action and information tokens. The persisted workflow's stage statuses, completion indicators, next action and approval/export restrictions still come from the server projection.

The optional `stage` URL parameter retains selection on reload, including the distinct Quality and Human approval choices that share a view. Selecting Drafting before a document exists still opens its existing readiness prerequisites. Sidebar navigation follows the selected view; creating a new version returns to definition through the existing workflow. Navigation runs no generation or approval operation.

Agent display translations now distinguish the interface language, translation target and original content language. When the original already matches the target, the redundant translation action and original marker are omitted. Foreign-language text still supports an explicitly requested, labelled translation and access to its unchanged original. Changing interface language does not alter canonical content, sources, human answers or approved documents.

Older agent records do not carry a dedicated content-language field. The display component first recognizes exact authored fixture pairs, then conservatively checks English/Spanish prose markers without using the project's output-language preference. Quoted spans and code are excluded from this display hint. Mixed or uncertain text retains the translation option; this is not a comprehensive language detector. An explicit content-language hint is also supported when it is known by the caller. No model call is added for language identification.

Regression coverage includes all five stage selections in EN/ES, reload, drafting prerequisites, shared-view approval selection, unchanged server progress and blocked exports, same-language button visibility, independent interface/target settings, EN/ES switching, cached explicit translations and access to original text.

Validation on 4 November 2026: `pnpm verify` passed (lint, strict TypeScript, 640 tests, 10 deterministic evaluations and production build). `pnpm test:e2e` against the production build passed all 68 scenarios. Provider calls were disabled; the display-translation browser test used a bounded mock response. The existing desktop/mobile and four analysis-export language combinations also passed.
