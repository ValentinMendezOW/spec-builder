# Isolated synthetic live workflow smoke

Run `scripts/smoke-live-workflow.ts` from `/app` after deployment. It constructs an isolated synthetic project in memory and exercises readiness, an editable answer suggestion, consistency, authoring and independent review through the actual application functions and configured provider models. It does not import persistence, create an application project, approve anything, download exports, execute generated code, or write external connectors.

Handcrafted fixture policy v2 specifies retry identity and the duplicate baseline, owner lifecycle and retention clocks, two read-only mock contracts, an exact synthetic input allowlist, service measurement and recovery targets, named contributor decisions, acceptance criteria, risks, dependencies and glossary. Each question receives source-grounded facts tailored to its accountable role and purpose. Answers are checked against the 4000-character canonical limit rather than truncated. New questions raised by consistency remain Open and stop the smoke; source completeness never bypasses consultation or approval.

Editable answer suggestions use private wire contract v3: the model selects verified evidence handles and the server expands canonical citations with exact literal snippets. The public suggestion still requires explicit human review and disposition and never records an answer or approval itself. The suggestion catalogue has at most 998 handles, reserving two of the API's 1000 enum values for the basis classification; excessive context fails before a provider call rather than truncating evidence.

The limit is six provider workflow calls: five normal steps plus at most one readiness evidence selection. The existing provider permits at most one schema repair attempt per call, so at most twelve HTTP requests. Normal application output limits are retained. Repair v2 selects only server-issued handles from at most 1000 verified evidence choices, with at most 12 choices per question. The server expands exact citations and preserves existing valid references, questions, priorities, blockers, unique IDs and known owners. Missing or duplicate rows, unknown or repeated handles, stale catalogue scope and lost supported quotations fail validation. A new conflict stops the smoke with `needs_clarification`; the script never manufactures an approval to proceed. Supplied synthetic harness answers are explicitly test inputs, not human approvals.

Requests, exact prompts, the SDK's strict output schemas, hashes, responses and final canonical output are archived under `/data/synthetic-workflow-smokes/<run-id>/`. Directories use mode0700 and files0600. These private files contain only the synthetic fixture and generated test artifacts; do not publish them in operational logs. Standard output contains safe status codes and model usage metrics only; error messages, prompt text, responses, credentials and source payloads are excluded.

```sh
cd /app
pnpm exec tsx scripts/smoke-live-workflow.ts
```

The script inherits `OPENAI_MODEL`, `OPENAI_REVIEW_MODEL`, `OPENAI_API_KEY` and the existing bounded timeout from the deployed environment. Do not print environment variables or pass credentials on the command line. A completed run still has zero approvals, exports blocked, zero application database writes and zero external writes. Inspect the summary's quality findings separately; this checks the workflow and provider integration, not human approval or universal model quality.

For an offline rehearsal:

```sh
SMOKE_ARCHIVE_ROOT=/tmp/spec-smoke-private pnpm exec tsx scripts/smoke-live-workflow.ts --offline
```

The Docker image includes scripts, `tsx`, canonical schemas and all configured prompt/configuration files. `/app` may be read-only to the image's `node` user. For a reviewed script downloaded after deployment, stage it in a private writable directory, verify its SHA-256 against the reviewed Git blob, and use symlinks to the existing `/app/{node_modules,lib,config,fixtures}` directories plus `/app/tsconfig.json`. Execute the staged script with `tsx --tsconfig <staging>/tsconfig.json` while keeping the working directory `/app`; do not replace application files or models. The private archive root can be selected with `SMOKE_ARCHIVE_ROOT`.
