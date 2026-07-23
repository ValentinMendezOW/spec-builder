# SpecBuilder implementation plan

## Architecture

SpecBuilder is a single Next.js App Router application. Route handlers form the server boundary; Prisma persists project snapshots, immutable versions, workflow transitions, usage, and audit events in SQLite. A PostgreSQL deployment uses the same domain/service layer with an adjusted Prisma datasource. All artifacts derive from one Zod-validated canonical project object.

The deterministic demo provider and mock Jira adapter make every local workflow available without credentials. Live OpenAI and Jira adapters are optional, server-only boundaries with timeouts, bounded retries, structured failures, and audit records.

## Data model and workflow

Canonical contracts cover project metadata, sources/chunks, clarifications, PRD sections and requirements, citations, findings, Jira items, approvals, versions, usage, workflow runs, and audit events. The application-controlled state machine records each allowed transition. Generation runs intake, authoring, deterministic checks, independent review, at most two targeted revisions, final validation, and human review.

## Major components

1. Source ingestion: extension/MIME/size checks, safe names, checksum, extraction, stable chunks.
2. AI boundary: mock and OpenAI Responses providers using versioned prompts and structured output.
3. Workflow: deterministic transitions, approval policy, immutable snapshots, metrics and audit trail.
4. Quality: traceability, acceptance criteria, duplicate/reference checks, transparent scorecard.
5. Jira and exports: parent-first backlog, CSV/ADF/dry-run, PRD Markdown/HTML/DOCX and reports.
6. Client workspace: dashboard and nine workflow tabs, split-pane review, citations, diffs and controls.

## Milestones

- M1: seeded vertical slice from sources through Jira CSV.
- M2: persistence, ingestion, versions, metrics, audit, APIs and all exports.
- M3: live provider and controlled Jira adapter, security hardening and evaluation harness.
- M4: unit/integration/E2E/accessibility verification, production build and visual QA.

## Risks and mitigations

- Document parsers are an untrusted boundary: limit size/types, sanitize names, fail clearly on scanned PDFs.
- Model output may be invalid: strict schemas, one repair attempt, deterministic validation, no auto-approval.
- Jira configuration varies: generic configurable CSV remains primary; publication is disabled by default.
- Demo depth can inflate scope: implement the complete core journey first; advanced editing remains constrained.

## Test strategy

Vitest covers schemas and deterministic services, integration tests exercise the mock workflow and routes, the evaluation harness runs ten stable fixture-based failure modes, and Playwright covers the complete demo journey plus axe accessibility checks. Final verification runs migration, seed, lint, typecheck, coverage, eval, build, and E2E.
