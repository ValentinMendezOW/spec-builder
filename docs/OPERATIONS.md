# Operations guide

## Local operating profile

The supported proof-of-concept profile is one application instance, one local SQLite database, the bundled demo data, `DEMO_MODE=true`, and Jira writes disabled. Do not load sensitive client documents into this profile. See `THREAT_MODEL.md` and `ASSUMPTIONS_AND_LIMITATIONS.md` before enabling external integrations.

## Start and stop

First-time setup:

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

Open `http://localhost:3000`. Stop the foreground development server with `Ctrl+C` and let in-flight work finish before database maintenance.

Production-build smoke run:

```powershell
pnpm build
pnpm start
```

Docker Compose:

```powershell
docker compose up --build
```

The Compose service migrates and seeds before starting, defaults to demo mode, persists SQLite at `/data/specbuilder.db`, and exposes port 3000. Stop it with `docker compose down`. `docker compose down -v` also destroys the named database volume and is recoverable only from a backup.

## Database and migrations

With the default `DATABASE_URL="file:./dev.db"`, Prisma resolves the database beside `prisma/schema.prisma` as `prisma/dev.db`. Do not commit it.

Create a development migration after reviewing the schema change:

```powershell
pnpm db:migrate:dev --name describe_change
pnpm db:generate
```

Apply checked-in migrations in a deployment:

```powershell
pnpm db:migrate
```

Never edit an already-applied migration. Review generated SQL, backup first, apply in a disposable copy, run verification, then promote. Moving to PostgreSQL requires a PostgreSQL datasource and newly reviewed migrations, not only a URL change.

## Backup and restore

For the local POC, stop the application and copy the SQLite database; copying a live database without its WAL state can be inconsistent.

```powershell
New-Item -ItemType Directory -Force -Path .\backups | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item -LiteralPath .\prisma\dev.db -Destination ".\backups\specbuilder-$stamp.db"
```

To restore, stop the application, preserve the current database under a different name, copy the selected backup to `prisma/dev.db`, start the app, and run a read-only smoke check. Production requires automated encrypted backups, retention policy, access control, integrity checks, point-in-time/recovery objectives, and scheduled restore exercises.

## Demo reset and deletion

Use **Settings → Reset demo** to restore the deterministic seeded project without touching unrelated local projects. Use the project deletion API/UI only with explicit confirmation. Deletion is a local cascade and does not retract files already downloaded, provider requests already processed, logs/backups, or Jira items. Production deletion must honor authorization, legal hold, retention, backup expiry, provider, and external-system obligations.

## Verification

Run focused commands while changing code, then the non-E2E suite:

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm eval
pnpm build
pnpm verify
```

Run browser tests with the documented Playwright setup:

```powershell
pnpm test:e2e
```

Do not report a command as passing unless that exact command completed successfully. Prompt changes require a new prompt version and evaluation/test update. Migration, provider, mapping, and parser changes require boundary-focused regression tests.

## Logs, metrics, and alerts

Use correlation IDs to connect API responses, workflow runs, model usage, transitions, and audit events. Routine logs allow identifiers, operation names, state transitions, latency, token counts, retry counts, status, and safe error codes. They must not contain raw sources, extracted chunks, source-filled prompts, generated document bodies, credentials, API/Jira tokens, or full Jira payloads.

The workspace displays mode, provider/model and prompt version, available token categories, estimated cost and pricing version, latency, outcome, revision loops, and audit history. Demo values are marked simulated. Unknown-model cost remains unavailable.

Production alerts should cover error/timeout/rate-limit spikes, extraction failures, blocked/failed runs, abnormal token or cost growth, Jira write attempts/partial failures/idempotency conflicts, audit persistence failure, storage/capacity, backup failure, and authorization anomalies. Establish owners and runbooks before launch.

## External-integration enablement

For live model mode, set `DEMO_MODE=false`, use an approved `OPENAI_API_KEY`, choose supported configurable models, verify provider/data policy and pricing, and exercise timeout/malformed/rate-limit cases with controlled test data. Never put the key in `NEXT_PUBLIC_*`.

For Jira, complete `JIRA_INTEGRATION.md`, validate a client-specific mapping and least-privilege sandbox account, and test dry run/partial/idempotent failure paths. Set `JIRA_WRITE_ENABLED=true` only for the controlled test window. The application still requires exact-version approval and a separate confirmation.

## Incident response

1. Disable external side effects (`JIRA_WRITE_ENABLED=false`; return to demo mode if model egress is in question).
2. Preserve redacted logs, correlation IDs, run/audit records, payload hashes, and returned external identifiers; do not copy raw documents into tickets or chat.
3. Rotate suspected credentials and revoke the relevant service-account access.
4. Determine affected projects, artifact versions, provider requests, exports, and Jira keys; reconcile uncertain writes before retrying.
5. Notify the accountable security/privacy/operations owners under the organization's process.
6. Contain, remediate, restore from a verified backup when needed, and rerun focused security/quality tests.
7. Record the human decision and follow-up audit evidence. Do not alter historical versions or audit records to “clean up” the incident.

## Production readiness gate

Before production: SSO/RBAC/tenancy; managed encrypted PostgreSQL/object storage; secret manager and egress allowlist; malware scanning and sandboxed extraction; authorization/CSRF/rate-limit testing; centralized allowlisted logging; backup/restore and disaster recovery; retention/deletion/legal hold; approved provider/model/prompt and evaluation thresholds; client Jira sandbox certification; service SLOs/on-call/runbooks; dependency and container scanning; penetration testing; and privacy, architecture, risk, control, legal, and operational approval.
