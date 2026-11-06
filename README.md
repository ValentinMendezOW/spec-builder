# SpecBuilder

See the [interactive SDLC process map](docs/sdlc-process-map.md) for each PoC’s place, BBVA participants and the requirements-to-testing handoff. Open it from **SDLC process / Proceso SDLC** in the sidebar.

SpecBuilder is an AI-assisted, multi-pass requirements workflow that converts source documents, workshop notes, existing tickets, and approved standards into a review-ready Business Requirements Document (BRD). The active pilot scope includes guided intake, source-grounded drafting, a Domain Quality Guide review, requirement traceability, targeted AI remediation, versioning, and mandatory human sign-off.

The existing PRD and Jira backlog implementation is preserved for future demos but hidden by default. Set `NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY=true` before building to restore that forward-looking experience.

It supports Product Owner and App Owner in defining and reviewing requirements. Generated artifacts remain untrusted drafts until a human approves the exact version. The application keeps `SOURCE-BACKED`, `INFERRED`, `MISSING`, `CONFLICTING`, and `HUMAN-APPROVED` states distinct.

The default mode is a complete deterministic local demo: no OpenAI call, no Jira call, and no credentials required.

Participant and acting-role names follow the BBVA terminology and stay identical in EN and ES. See [role terminology and compatibility](docs/bbva-role-terminology.md) for the role catalogue, historical-data handling and prototype permission boundaries.

## Requirements

- Node.js 22 or later
- pnpm 10.14.0 through Corepack
- Windows PowerShell commands are shown below; use `cp .env.example .env` on macOS/Linux
- Docker Desktop/Engine with Compose is optional

## Install and run locally

```powershell
corepack enable
corepack prepare pnpm@10.14.0 --activate
pnpm install --frozen-lockfile
Copy-Item .env.example .env
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000), then select **Open demo project**. The checked-in `.env.example` sets `DEMO_MODE=true`, so this path works without an API key. Keep the literal `true` to expose the guarded demo shortcuts.

For live generation, set `DEMO_MODE=false` and configure `OPENAI_API_KEY` privately on the server, then restart it. If live mode has no usable key, Dashboard and Settings show a configuration warning instead of inviting failing AI actions. Prepared examples can still use their fixed content, but live deployments never expose the demo reset or curated batch shortcuts.

For later starts, run:

```powershell
pnpm dev
```

## Run with Docker Compose

```powershell
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Compose defaults to `DEMO_MODE=true`, `JIRA_WRITE_ENABLED=false`, and a persistent named SQLite volume. Stop with `docker compose down`. Removing the volume with `docker compose down -v` permanently removes its local database unless backed up.

For live OpenAI mode, a single-host deployment, health checks, persistence,
and update instructions, see [Deployment](docs/DEPLOYMENT.md).

## Demo flow

The seed creates the **Alta Digital PyME: Expediente Unico** project. The full demo pack contains a product brief, systems and controls memo, operations plan, reference BRD, Domain Quality Guide, domain glossary, and control references.

1. Open the demo project and inspect source authority, safe previews, and stable chunks.
2. Run readiness analysis; review the retention conflict, ambiguous channel coverage, missing NFRs, and targeted questions.
3. In server demo mode, choose **Complete discovery with demo example**, review the visibly labelled proposals, and explicitly confirm the ordinary answers together. Review the separately prefilled retention resolution and submit it through the existing composer. Loading a proposal never records it as a human answer. The normal per-question discovery controls remain available. Voice input remains paused behind its existing feature flag.
4. Generate the canonical BRD and inspect its requirement-to-source evidence.
5. In server demo mode, **Review and apply safe corrections** runs the existing quality review and eligible corrections together. It leaves human-owned findings unresolved.
6. Review the visible, editable suggested rationale for any human-owned finding and explicitly confirm it. The named App Owner or Product Owner must separately attest and approve the exact document version; no shortcut supplies that approval.
7. Download the BRD, traceability, quality, metrics, and audit package.

Use [the timed demo script](docs/DEMO_SCRIPT.md) for a client presentation. **Presentation mode** opens a compact six-stop guide; **Open prepared example** creates an isolated editable draft with fixed results, and **Full workspace** returns to the complete interface without losing edits.

The [13 October workshop changes](docs/workshop-feedback.md) add full-draft and section feedback, quality ratings, actionable findings, and BRD version comparisons in Run history. Changed contributor context is checked for consistency before the first draft. Approval and export remain separate human decisions.

The guided setup now saves six short steps on the server so users can return after navigation or reloads. It captures the business problem, outcomes, scope, people, source plan, and Quality Guide without treating a plan as uploaded evidence. A persistent English/Spanish interface switch leaves entered text and the document output language intact. **Sources & Traceability** connects exact excerpts, requirements, sections, criteria and recorded audit history in their saved version context. The quality indicator presents up to three concrete actions and explains the actual scoring contributions; provisional checks remain distinct from formal review. See the [guided demo](docs/DEMO_SCRIPT.md) and [draft API](docs/API.md). Apply the resumable-onboarding migration through `pnpm db:migrate` before starting this version.

The [ideation and functional analysis update](docs/IDEATION_AND_ANALYSIS.md) groups existing work into **Ideation & definition** and **Requirements generation & review**, adds explicit pending-context notes, and keeps the full section editor. Interface language and document output language are independently selected. Approved versions can be downloaded as an **Analysis Document** in DOCX or a real, paginated PDF, both derived from the same current-cycle data without model calls. No additional database migration is needed for this update.

This is an additional **enhanced functional Analysis Document**, bringing together requirements, source evidence, human decisions, open questions, quality findings and the version's approval record. It complements the existing outputs; it does not assert conformity with an officially validated bank template or claim measured quality gains.

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env` or place secrets in a `NEXT_PUBLIC_*` variable. Demo shortcut endpoints require the explicit server setting `DEMO_MODE=true`; a prepared fixture on a live deployment does not enable them.

| Variable                                 | Default/example            | Purpose                                                                    |
| ---------------------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| `DEMO_MODE`                              | `true`                     | Uses the deterministic provider and prevents external model calls.         |
| `DATABASE_URL`                           | `file:./dev.db`            | Prisma database URL; the default resolves to `prisma/dev.db`.              |
| `OPENAI_API_KEY`                         | empty                      | Server-only key used only when demo mode is false.                         |
| `OPENAI_MODEL`                           | configurable value         | Authoring/readiness model; availability depends on the configured account. |
| `OPENAI_REVIEW_MODEL`                    | defaults to `OPENAI_MODEL` | Quality review and targeted remediation model.                             |
| `MODEL_TIMEOUT_MS`                       | `60000`                    | Explicit model-call timeout in milliseconds.                               |
| `MODEL_MAX_INPUT_CHARS`                  | `200000`                   | Aggregate live-model input ceiling before any external request is made.    |
| `MAX_UPLOAD_BYTES`                       | `10485760`                 | Per-file upload limit (10 MiB by default).                                 |
| `NEXT_PUBLIC_ENABLE_DOWNSTREAM_DELIVERY` | `false`                    | Shows the preserved PRD and Jira future-demo flow after a rebuild.         |
| `JIRA_WRITE_ENABLED`                     | `false`                    | Master server-side switch for optional Jira Cloud writes.                  |
| `JIRA_BASE_URL`                          | empty                      | Allowlisted Jira Cloud site base URL.                                      |
| `JIRA_PROJECT_KEY`                       | empty                      | Default target project; client mapping must still validate it.             |
| `JIRA_EMAIL`                             | empty                      | Server-only Jira Cloud service-account email.                              |
| `JIRA_API_TOKEN`                         | empty                      | Server-only Jira Cloud token; never stored in the database.                |

Live model mode requires `DEMO_MODE=false` plus an approved key and available model names. The checked-in model prices are a dated configuration snapshot; verify current pricing and governance before relying on cost estimates.

When the forward-looking delivery flag is enabled, Jira exports and dry runs need no credentials. Before any real write, follow [the Jira integration guide](docs/JIRA_INTEGRATION.md). Write-back additionally requires an approved exact PRD, no unhandled Critical finding, validated target/fields, enabled server configuration, a current dry run, a second human confirmation, and a unique idempotency key. The POC is not evidence of acceptance against a client Jira environment.

## Commands

```powershell
pnpm dev              # local development server
pnpm db:generate      # generate Prisma client
pnpm db:migrate       # apply checked-in migrations
pnpm db:migrate:dev   # create/apply a development migration
pnpm db:seed          # idempotently seed/reset the demo project
pnpm lint             # ESLint
pnpm typecheck        # strict TypeScript check
pnpm test             # Vitest unit/integration tests
pnpm test:coverage    # coverage report
pnpm test:e2e         # Playwright production end-to-end/accessibility tests; build first
pnpm eval             # ten-case deterministic evaluation harness
pnpm build            # production build
pnpm verify           # lint, typecheck, tests, eval, and build (not E2E)
```

Run commands individually when diagnosing a failure. Do not treat a generated document, a passing schema, a score, or a green test as business/control approval.

## Architecture

Next.js route handlers validate writes and return a correlation ID. Zod schemas in `lib/schemas` own canonical contracts. A deterministic state machine in `lib/workflow` controls the fixed workflow. `lib/ai` contains mock/live provider boundaries; `lib/validation`, `lib/jira`, and `lib/exports` are deterministic. Prisma stores the current validated snapshot plus source chunks, runs/transitions, append-only artifact versions, model usage, approvals, Jira idempotency/results, and audit events in SQLite.

Every PRD, traceability, Jira, quality, and document export derives from the same canonical PRD object. Uploaded text is untrusted data and is isolated from versioned system prompts. The model has no tool, approval, state-transition, or publication authority.

See [Architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [Threat model](docs/THREAT_MODEL.md), [Operations](docs/OPERATIONS.md), [Evaluation](docs/EVALUATION_GUIDE.md), and [Assumptions and limitations](docs/ASSUMPTIONS_AND_LIMITATIONS.md).

## Repository map

```text
app/           Next.js workspace and validated route handlers
components/    accessible enterprise workflow UI
lib/           schemas, ingestion, workflow, providers, validation, Jira, exports
prisma/        SQLite schema, migration, and idempotent demo seed
config/        active BRD template, preserved PRD template, profiles, Jira mapping, pricing
prompts/       immutable versioned system prompts
fixtures/      demo/evaluation content
evals/         repeatable deterministic evaluation harness
tests/         unit, integration, and end-to-end tests
docs/          architecture, security, API, operations, Jira, demo, evaluation
artifacts/     generated QA screenshots and reports (ignored)
```

## Important limitations

The persona selector is not authentication; SQLite targets one local instance; local data is not application-encrypted; uploads are not malware-scanned/sandboxed; OCR is absent; mock usage is simulated; live models can still be wrong; generated controls need accountable review; client Jira fields vary; Jira Data Center write-back and two-way synchronization are out of scope. Read [the full limitations](docs/ASSUMPTIONS_AND_LIMITATIONS.md) before using this proof of concept beyond local testing.
