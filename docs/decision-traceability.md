# Workflow progress and decision traceability

## Scope

The SDLC navigation tab has been removed. `docs/sdlc-process-map.md` remains an internal reference. The compact workspace header uses the five existing stages: discovery, drafting, quality review, human approval and export. Its percentage is the count of completed stages divided by five. Selecting a screen never completes a stage. Model operations do not increment an estimated progress counter.

Preparing exports is an explicit action using the existing workflow. The server first generates the canonical export bundle under the exact-version approval policy, then records the existing `EXPORTED` transition. Opening a download screen or a GET download does not mutate the project. Completion means the approved package was prepared, not that a client downloaded or accepted it.

## Existing audit stream, extended

Relevant actions append a structured decision to the existing `auditEvents` stream. This covers clarification responses and deferrals, conflict resolution, permission to draft, new versions and their scope changes, source additions, document edits, participant input, feedback, AI proposals and their explicit acceptance, quality finding decisions and human approval.

Each new decision carries the project, current cycle, document version, server time, request correlation, action, rationale, author attribution and affected item references. Source references carry identifiers and checksums. Before/after references point to controlled canonical `PROJECT_SNAPSHOT` records in the existing `ArtifactVersion` store. These snapshots omit `auditEvents` to prevent recursive references. They retain the project evidence privately rather than placing source bodies into audit metadata or operational logs.

The database transaction stores the project, snapshots and audit entries together. An optimistic baseline rejects stale updates. The action and correlation identify retries: repeating the same input returns the saved result without another workflow transition; reusing the same action/correlation for different input returns a conflict. Different actions can share a correlation. A new intentional request must use a new correlation. Browser writes assign one automatically. Repeating a failed model request retains its failure without another model call. A repeated completed suggestion request is rejected with a conflict pointing the caller back to the recorded proposal; it does not create another proposal.

Prior events are append-only. A replacement decision references the previous event instead of rewriting it. A batch is marked superseded only when its complete affected-item set is replaced; changing one question does not mark all other responses in that batch obsolete.

## Identity and approval

The account menu allows a person to declare a name independently of the selected BBVA role. A stable local identifier survives role changes and reloads. This is **local attribution, not authentication**. Browser requests cannot claim an authenticated, system or model identity. Historical records without an explicitly recorded name show `Not recorded` / `No registrado`; role names and internal IDs are not substituted for a person's name.

Names and roles are saved at the time of the action. Later profile changes do not relabel history. The configured reviewer remains a project responsibility, distinct from the person recorded as acting. Existing approval roles, explicit attestation and exact-version export restrictions remain in force.

## Reviewing decisions

Open **Traceability → Decisions**. Filter by author, stage, type, date or document version. Expand a decision to read its rationale, AI proposal (when recorded), original evidence and saved before/after values. Links navigate to affected current items. Version history offers a direct link to the relevant decision filter.

Historical snapshots are read through the existing versions endpoint with `?decisionSnapshot=<id>`. The server checks project ownership, the recorded decision reference and the content hash. Reading a snapshot does not mutate a project or call a model.

AI suggestions are visibly proposals until a person explicitly records a response. Accepted suggestions retain the proposal reference and the final human response separately. Existing records are not retroactively assigned a person or reconstructed proposal.

## Deployment and validation

Run `pnpm db:generate` and `pnpm db:migrate` before starting the new build. The migrations `20261110000000_decision_traceability` and `20261110010000_approval_attribution` add nullable attribution/reference columns and retain existing rows. Keep the normal database backup before deployment. No new runtime dependency is required. For a full rollback, restore the matching pre-deployment database backup with the previous application revision: older strict canonical parsers do not know the new audit fields. Leaving the nullable database columns in place is harmless, but reverting only the source code is not sufficient after new decisions have been saved.

The test suite serializes test files because several integration tests share the SQLite database. Tests cover structured records, legacy parsing, atomic rollback, stale requests, retries, cross-project snapshot isolation, local attribution boundaries, supersession, actual-stage progress and exact approval gates. Production browser checks cover the compact header, presentation mode, decision filters, original snapshots and desktop/mobile navigation.

The existing explicit demonstration reset still clears that demonstration workspace. It is not an archival retention feature. For ordinary work, start a new version to preserve the complete previous cycle.

## Verification on 2026-11-10

- `pnpm verify` passed against an isolated, migrated SQLite database: lint, strict typecheck, 756 tests in 74 files, all 10 deterministic evaluation cases and the production build.
- `pnpm test:e2e` passed all 97 Chromium scenarios against that production build with a separate demo database and external model calls disabled.
- The decision timeline was additionally checked in English and Spanish at desktop and mobile widths, including a settled-sidebar geometry check. Original snapshots, author attribution, superseded decisions and version links were inspected.
- No production deployment or live provider validation was performed for this change. The Docker startup already runs the additive migrations through `pnpm db:migrate`.
