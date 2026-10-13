# Workshop feedback — 13 October 2026

The Spanish and English call notes describe one workflow: question the request and reconcile contributor/source gaps, generate a complete initial BRD, then collect feedback and improve the document before named approval and Word export. A later change starts another intake cycle in the same project while preserving its earlier documents, evidence, decisions, and reviews.

## Intake and contributor review

The earlier two-question cap is removed. Readiness includes the actual problem, proposed solution, evidence, measurable outcomes, scope boundaries, and tailored questions for Business Analyst, Product Owner, Architect, and Risk or Control Reviewer contributors. Users can add named contributors and record their input or a reason it is not required. Recorded answers retain human provenance; contributor input and feedback are canonical snapshot data. Acting-role selection and role responsibilities remain available without implying authentication or granting model approval authority.

Voice input uses the browser's speech recognition service when supported, with English and Spanish speech languages. Recording starts only on the user's action. The transcript is editable and must be explicitly inserted into the text field, then submitted separately. Unsupported/denied speech capture leaves typing available. Microphone access is allowed only for the app's own origin and still requires the browser's permission. Automated tests verify staging, question isolation, permission denial, and unsupported-browser fallback; they do not verify a physical microphone or the browser's external speech service.

The AI answer shortcut proposes an editable answer, states whether it is source-backed or an assumption, and validates every citation on the server. It never records an answer or closes a question by itself. A proposal requires an explicit human disposition before submission; editing it requires that choice again. Each question has its own composer and voice staging, so changing questions clears unsubmitted material. Successful and rejected model calls retain usage records; operational audit messages exclude answer/source payloads.

Changed contributor, source, scope, and answer context triggers a consistency check before drafting. The live check is a bounded provider call and every returned question remains open for a human decision. Conflicts cannot be cleared by a model-returned status. The offline demo checks direct quantity/negation conflicts between contributor statements; it is deliberately limited and is not a semantic consistency benchmark.

## Draft and version review

Users react to a complete first draft inside the BRD workspace. Sources, requirement evidence, section and requirement edits, and conflict details remain expandable. Each section shows a deterministic quality rating with its criteria: content completion, valid evidence, linked acceptance criteria, and unresolved findings. Initial draft ratings are clearly provisional and do not fabricate a formal quality report. These ratings are review aids, not approvals or measured model-quality scores.

Thumbs up/down usefulness feedback can be recorded for a full draft or section. Each record names its version and contributor and persists across reloads. Feedback alone does not change the BRD, its version, or its approval records.

Run history includes saved BRD snapshots with previous-version selection, actor, timestamp, change reason, section before/after text, full requirement changes, and citation-change flags. Comparisons also include canonical business objectives, stakeholders, journeys, dependencies, risks, open questions, decisions, source appendices, and document details. The current workspace highlights changed sections/requirements and exposes their comparison. Snapshot comparison is deterministic; model-authored summaries are not the authority for the change log.

## Starting another version

“Start new version” is an explicit human action in the BRD workspace and Run history. Its dialog collects a reason, reviewed scope notes, and output language; cancel leaves the document unchanged. Scope notes are stored separately from the original business notes so the named QA reviewer and Quality Guide settings remain intact. The action continues the same project and returns the user to source review; it does not silently create another project or generate a draft.

The server archives the previous intake context, including source hashes and passages, discovery questions and answers, contributor input, quality report/findings, and controlled prompt/run provenance. History can inspect that archived context read-only for its matching version. Approved snapshots remain locked. Current PRD, QA, and clarification state are cleared for the new cycle; sources, previous document versions, feedback, usage, and historical approval records are retained. Named contributors must provide input for the new cycle.

New sources can then be added without erasing earlier documents or their archived evidence. The server assigns monotonically increasing draft and approval version identifiers independently of model output. A newly generated version has no inherited approval and cannot be exported until its own review and named approval match the exact current snapshot.

## Shared interface cleanup and useful navigation

Removed Human/AI labels from the top journey, topbar mode/review chips, the setup checklist sidebar, the Pilot definition of done dashboard block, and repetitive draft badges. Current persona and actionable responsibilities remain visible. Fresh source intake resumes discovery instead of opening an empty BRD.

Dashboard Open findings and Requirements expose specific items and evidence; their links focus the affected requirement or review item. The evidence drawer includes every affected requirement and the selected section, and opens the exact finding in quality review. Source dates come from stored canonical metadata; hardcoded greeting identity, extraction times, and generated export sizes have been removed.

Every actual download, including DOCX and run-metrics files, uses the same server approval predicate: the current document must match its recorded human approval, immutable approved snapshot, and passing QA. The UI disables downloads and printing with the actual server reason when this gate is not met. Draft version history and metrics remain inspectable without enabling an export.

## Verification and release status

Verification on 13 October 2026 passed `pnpm lint`, `typecheck`, `test` (**125 unit/integration tests**), `eval` (**10/10 deterministic cases**), `build`, and `test:e2e` (**12 production browser scenarios**), using Node 23.11.0 and pnpm 10.14.0. The prompt/configuration asset reader no longer produces the earlier broad-filesystem-tracing build warning. Run `pnpm build` before `pnpm test:e2e`; browser checks start a built server with their own disposable SQLite database. Local development uses Webpack to avoid the previously observed Turbopack/Prisma development issue.

The browser suite covers named contributions, written/voice fallback, reviewed transcripts, question switching, explicit AI-proposal disposition, provisional ratings, feedback without document/approval mutation, ordinary requirement edits with preserved evidence, version comparisons, named sign-off/export, exact export locks, actionable findings, and accessibility. Its complete journey continues from an approved snapshot through an explicitly started new cycle, archived source/QA inspection, a new source, renewed stakeholder questions and human decisions, and a higher-numbered regenerated draft. It verifies the earlier snapshots, sources, and approval records remain unchanged and the new draft's export remains locked. SQLite integration tests additionally verify regeneration, current-version approval, and export binding across cycles.

The source is prepared on `codex/reconcile-workshop-feedback` for the requested release. **Deployment verification is pending:** publishing status, deployed commit, service health, and production smoke evidence must be recorded by the release owner before marking deployment complete. Local checks do not establish that a public service is running the new version. No Jira/Xray/Padawan writes or generated-test execution are part of this release. No major dependency was added; provider credentials remain server-only. A real live-provider request and physical microphone/service check are not established by the automated browser mocks.

Cloud placeholders intermittently caused empty baseline-file/dependency reads in Documents. Exact Git blob identities restored baseline files while preserving authored edits and the ignored `.git.cloud-before-review` backup. Final build/browser checks used the stable source mirror at `/Users/Valente/.codex/verification/20261013/spec-builder`, outside cloud-synced Documents, with disposable databases. The release must use that verified source and retain private source/provenance data outside operational logs and Git.
