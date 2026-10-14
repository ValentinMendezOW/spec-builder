# Isolated synthetic live workflow smoke

Run `scripts/smoke-live-workflow.ts` from `/app` after deployment. It constructs an isolated synthetic project in memory and exercises readiness, an editable answer suggestion, consistency, authoring and independent review through the actual application functions and configured provider models. It does not import persistence, create an application project, approve anything, download exports, execute generated code, or write external connectors.

Handcrafted fixture policy v2 specifies retry identity and the duplicate baseline, owner lifecycle and retention clocks, two read-only mock contracts, an exact synthetic input allowlist, service measurement and recovery targets, named contributor decisions, acceptance criteria, risks, dependencies and glossary. Each question receives source-grounded facts tailored to its accountable role and purpose. Answers are checked against the 4000-character canonical limit rather than truncated. New questions raised by consistency remain Open and stop the smoke; source completeness never bypasses consultation or approval.

Editable answer suggestions use private wire contract v3: the model selects verified evidence handles and the server expands canonical citations with exact literal snippets. The public suggestion still requires explicit human review and disposition and never records an answer or approval itself. The suggestion catalogue has at most 998 handles, reserving two of the API's 1000 enum values for the basis classification; excessive context fails before a provider call rather than truncating evidence.

Consistency wire v3 separates active conflicts, each linked to its actual clarification question, from observations acknowledging a current audited human resolution. Only server-issued resolution handles for this exact project, run and input fingerprint can be acknowledged. Observations never resolve other questions or blockers. New question identities retain their wording, rationale, owner, section, requirement, purpose and literal evidence; identical human-answered questions can be reused, while changed context stays Open. Ambiguous or duplicate Critical bindings reject before application with billed usage retained. Known Open blockers remain visible under a current human drafting authorization; the model must not re-emit them as new questions or fake resolutions. Historical prompt versions remain available, and v3 uses a new cache namespace and current prompt checksum.

Authoring wire v5 and targeted revision wire v3 require `referenceHandles` on every section, objective, journey, requirement, dependency and decision. The earlier indexed binding table is rejected by the new wire; missing selections are never filled or indices guessed. The server still validates the exact selected-source snapshot, unique artifact IDs and unique selections, expands literal citations, and marks requirements with empty evidence unresolved, inferred, Low confidence and Needs review. The previous effective 300-artifact ceiling remains enforced. Public canonical documents and approval/export authority are unchanged.

One shared SDK formatter interns identical enum definitions into `$defs` while preserving every object, required-field and cardinality constraint and the SDK parser. The global enum and per-enum string limits are checked on that exact schema before provider calls. Budget checks, actual transport and both private archive writers use the same formatter, schema name and schema hash. No source choices are discarded, and workflow call/retry limits are unchanged.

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

## Resume an explicitly reviewed synthetic intake

The ordinary harness intentionally stops when critical blockers remain. Its canned role facts never resolve a typed blocker, even when the associated question has an Answered response. `scripts/resume-synthetic-workflow.ts` is a separate opt-in continuation for a privately reviewed, archived policy-v2 synthetic run. It uses the actual blocker resolution, consistency, authoring and review functions; it never uses drafting overrides or creates a human document approval.

Before running it, privately inspect the archived `synthetic-input.json` and `canonical-output.json`. Use the exported `validateSyntheticResumeInput` helper to parse and hydrate legacy blocker strings, and `buildAuthoredEvidenceCatalogue` to obtain the exact source hash and literal source passages. These helpers perform no model, database or account calls. Keep any inspection output in a mode0600 file inside a mode0700 directory. Each decision must specifically address its blocker and cite the supporting handcrafted policy. A plausible or unrelated literal passage is insufficient. If the policy does not contain the required decision, stop and author a separately reviewed synthetic policy revision for a fresh run; do not force this resume or fabricate support.

The reviewed decision JSON has these exact fields:

- `synthetic: true`, `fixtureVersion: "2.0.0"`, the exact archived `runId`, and the exact catalogue `sourceHash`.
- `actor: {"actorId":"reviewed-synthetic-test-input","actorDisplayName":"Reviewed synthetic contributor fixture; not document approval"}`.
- `decisions`: one or more entries containing the exact `blockerId` and current `inputFingerprint`, a human-authored `response` and `evidence` (10–4000 characters each), `confirmed: true`, and at least one canonical `sourceReferences` entry with a literal included-source quotation and exact metadata.

There are no default decisions. The helper rejects user projects, changed policy/source/scope, injected historical answer content, mismatched run/source hashes, unknown or duplicate blocker IDs, stale fingerprints, nonliteral citations, and other actor identities before any provider call. An incomplete decision file leaves unreviewed blockers Open and makes zero calls. The entire file validates before any applied decision is retained in the new private output; the original archived files remain untouched.

```sh
cd /app
pnpm exec tsx scripts/resume-synthetic-workflow.ts \
  --source-archive /data/synthetic-workflow-smokes/REVIEWED_RUN_ID \
  --decisions /data/private-synthetic-review/reviewed-decisions.json
```

The source directory must contain the original `synthetic-input.json` and `canonical-output.json`; the path placeholder above must be replaced with the actual reviewed run. Use `--offline` for a mock rehearsal. `SMOKE_RESUME_ARCHIVE_ROOT` optionally selects the new private archive root (default `/data/synthetic-workflow-resumes`). New output lives in a unique resume directory and records the original input hashes, reviewed decision file, source catalogue, exact requests/prompts/schemas, responses, prompt and schema hashes, usage, and final canonical snapshot. Modes remain0700/0600 and standard output contains safe summaries only.

The continuation permits at most **three new workflow calls**: consistency, authoring, and independent review, with the existing SDK's at-most-one schema retry per call (**six HTTP requests maximum**). Normal output budgets are retained. If consistency raises any new question or blocker, it stays Open and the continuation stops before authoring; it never silently answers it. A completed continuation remains an unapproved synthetic draft, with zero application database and external writes and exports denied. Quality findings are reported separately; completion verifies the integration and reviewed synthetic intake, not universal model quality or human sign-off.

The local v3 follow-up passed 69 focused consistency, collaboration, provenance and synthetic-harness checks and two independent read-only reviews. Exact full-suite checks and a fresh live continuation are still pending. The earlier private continuation that stopped after resolved summaries were returned as conflicts retains its original charged usage and archive; it is not a completed authoring/review proof.

The private aa14 continuation then passed consistency with zero Open blockers/questions. Its schema-valid primary authoring response was rejected because only 21 indexed bindings were provided for 51 artifacts; exact diagnostics identified the missing completeness condition. That response and charged usage remain archived. The local v5 follow-up passed 90 focused checks, including actual fake-SDK transport/private-schema hash equality and unsupported-evidence gates. Final full checks and a fresh live authoring/review continuation remain pending; this is a structural reliability fix, not a model-quality or approval claim.

The exact v5 tree `ffab8d526ec1228258d19811fdf91ba9263b8ce5` passed all six local checks: lint, typecheck, 270 unit/integration tests, 10/10 deterministic cases, production build and 15 production browser scenarios. Its bounded private live continuation then passed consistency and v5 authoring with zero Open questions or blockers. The independent reviewer was not called: the complete review context was 261,437 characters, exceeding the unchanged 200,000-character guard. The generated immutable Draft, exact citations, two charged calls and original failed summary remain privately archived. This proves live generation, not independent review or final approval.

The next review-only transport interns structurally identical full source-reference objects into one server-owned alias table. It preserves every source passage, draft artifact, clarification answer, stakeholder contribution, blocker decision, finding and configuration value, including unsupported reference metadata, ordering and duplicates. A strict inverse verifies the exact original serialized JSON and hash; no citation is repaired, normalized or discarded. New review prompts explain how to resolve the aliases and require the critic to independently check their actual evidence. Alias and transport hashes grant no source validity, human resolution or approval authority. The configured input guard, reviewer model, output budget, provider retries and canonical review output remain unchanged.

A separate private operator proof may perform one independent review on that exact audited synthetic Draft, with its original archive hashes and two-call provenance pinned. It allows at most one workflow call and two SDK attempts, makes no application database or external writes, and preserves the Draft, sources, immutable versions and human intake context. It cannot approve or export. Full local checks for the lossless projection and actual live review completion are pending; historical rejected and blocked runs remain part of the evidence record.
