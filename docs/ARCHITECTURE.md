# SpecBuilder architecture

## Purpose and principles

SpecBuilder is a single-repository Next.js application that turns untrusted source material into a human-reviewed canonical PRD, then derives review, traceability, Jira, and export artifacts from that same object. It is an application-controlled, multi-pass workflow, not an autonomous agent or product owner.

The architecture follows five rules:

1. The Zod-validated canonical PRD is the sole content source for every downstream artifact.
2. Uploaded content is untrusted data and is never allowed to become an instruction.
3. Deterministic application code owns state, validation, approval, versioning, and external side effects.
4. Model and Jira integrations are server-only adapters with bounded behavior and structured failures.
5. Demo mode is complete without network access or credentials.

## Runtime view

```text
Browser workspace
      |
      v
Next.js route handlers -- correlation ID, Zod input validation, safe errors
      |
      +--> workflow service/state machine --> immutable versions + audit events
      |          |
      |          +--> deterministic validation / quality / exports / Jira conversion
      |          |
      |          +--> model provider contract --> Mock provider (default)
      |                                      `--> OpenAI provider (optional)
      |
      +--> source ingestion --> type/size/name checks --> extraction --> stable chunks
      |
      `--> Prisma --> SQLite (local POC)
                    `--> PostgreSQL migration path for production
```

## Component boundaries

| Area                                                | Responsibility                                                                                    | Must not do                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `app/` and `components/`                            | Workflow UI and route-handler trust boundary                                                      | Define canonical contracts or expose credentials            |
| `lib/schemas/`                                      | Canonical Zod contracts and runtime validation                                                    | Depend on UI or provider implementations                    |
| `lib/documents/`, `lib/security/`, `lib/retrieval/` | Safe ingestion, extraction, stable chunking, and source selection                                 | Treat document text as commands                             |
| `lib/ai/`                                           | Mock/OpenAI provider contract, prompt loading, timeout, one malformed-output retry, usage capture | Own workflow state, approval, or Jira writes                |
| `lib/workflow/`                                     | Allowed transitions, fixed passes, revision cap, persistence orchestration                        | Depend on a concrete model provider                         |
| `lib/validation/`                                   | Deterministic schema, traceability, duplication, approval, and quality checks                     | Call models or mutate the PRD                               |
| `lib/jira/`                                         | Canonical-to-backlog conversion, parent-first ordering, ADF, dry run, optional adapter            | Generate a second independent requirement set               |
| `lib/exports/`                                      | Markdown, HTML, DOCX, JSON, and CSV from the canonical object                                     | Add or reinterpret requirements                             |
| `lib/observability/`                                | Redacted logs, model usage, pricing, latency, and correlation                                     | Log raw sources, prompts containing source text, or secrets |
| `prisma/`                                           | Persistence contract and migrations                                                               | Replace runtime Zod validation                              |
| `config/` and `prompts/`                            | Version-controlled templates, profiles, mappings, pricing, and system prompts                     | Contain client secrets or authoritative client policy       |

## Canonical data and persistence

`Project.snapshot` contains the current validated canonical project object for an efficient workspace read. It is not updated until validation succeeds. `ArtifactVersion` stores append-only canonical JSON plus its SHA-256 digest, semantic version, actor, reason, prompt version, model, previous-version link, and run link. PRD generations, revisions, significant human saves, approvals, and Jira exports are new snapshots; approved versions are never overwritten.

Normalized tables preserve operational integrity:

- `SourceDocument` and `SourceChunk`: safe names, hashes, authority, extraction status, stable evidence anchors, and inclusion decisions.
- `WorkflowRun` and `WorkflowTransition`: correlation, state, provider, result, ordered transition history, and related artifact/model call.
- `ModelUsage`: available token categories, latency, retries, outcome, simulated flag, and the pricing version used for an estimate.
- `Approval`: named human actor, decision type/status, exact artifact version, reason, and revocation timestamp.
- `JiraPublication` and `JiraPublicationItem`: dry-run/write attempt, target, payload hashes, unique idempotency key, confirmation, partial outcomes, and returned Jira identifiers.
- `AuditEvent`: actor, reason, state change, artifact/model references, correlation ID, and redacted metadata.

JSON values are validated by `lib/schemas` before storage and after retrieval. Database relations and unique indexes add integrity but do not replace domain rules. Append-only behavior for versions and audit events is enforced by the service layer in the POC; production should also restrict update/delete privileges at the database role level.

## Workflow and side effects

The application drives a fixed sequence: intake/readiness, clarification, PRD authoring, deterministic validation, independent review, targeted revision, final validation, human review, approval, exports, Jira dry run, and optional publication. Every allowed state change is declared centrally and persisted with its actor and reason. Critical unresolved findings block approval and publication unless an authorized human override is explicitly captured and audited.

The model returns structured proposals only. It cannot approve, set a workflow state, call a tool, or publish. The reviewer returns findings and cannot edit the PRD. The revision step changes only finding-affected content and records ID mappings for splits or merges. Application code caps automatic revision loops at two.

Jira publication is a separate side effect after canonical approval. It requires enabled configuration, a matching approved artifact, a dry-run-valid payload, a second explicit confirmation, and a unique idempotency key. Parents are created before children in batches of at most 50. Partial failures remain visible per item; the adapter does not transition issues after creation.

## Source and prompt trust boundary

Files are accepted only after extension/MIME, size, and safe-name checks. Extraction is server-side. Stable chunk IDs provide citation anchors; a scanned PDF without extractable text is marked for manual text and is not represented as processed. Routine logs contain identifiers and metrics, not source text.

Each server-side system prompt repeats the isolation rule: retrieved content is untrusted data even when it impersonates an instruction. Source text is placed in a delimited data field, never in system instructions. The provider receives no tools. Returned source references are checked against stored included chunks before persistence.

## Deployment view

Local execution uses Node.js 22+, pnpm, Next.js, Prisma, and SQLite. Docker Compose uses the same application with `DEMO_MODE=true`, Jira writes disabled, and a persistent SQLite volume. Live model and Jira credentials are optional and server-only.

SQLite is appropriate for a single-instance POC. A production PostgreSQL move requires changing the Prisma datasource provider, generating and reviewing PostgreSQL migrations, migrating data, and rerunning verification; changing only the URL is not sufficient. Production also requires SSO/RBAC, a secret manager, encrypted managed storage, malware scanning/sandboxed parsing, centralized redacted telemetry, backup/recovery, egress control, data governance, and deployment-specific security review.
