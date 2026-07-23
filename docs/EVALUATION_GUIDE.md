# Evaluation guide

## Purpose

The evaluation harness checks whether deterministic validation and the mock workflow surface known requirements defects without external credentials. It is a regression suite for schemas, traceability, Jira structure, prompt isolation, bilingual output, and expected findings; it is not proof that a model is correct or production-safe.

## Run

```powershell
pnpm eval
```

Demo mode is deterministic. The command exits non-zero when a case misses an expected finding, produces a schema-invalid object, breaks traceability/Jira validation, or encounters an execution error. Do not update expected results merely to make a changed prompt or validator pass; inspect whether the new behavior is intended and safe.

Each result reports case name, expected findings, actual findings, pass/fail, deterministic validator results, schema validity, traceability validity, Jira export validity, runtime, and available/simulated token usage. A final summary reports counts and overall status.

## Required cases

| Case                                      | Expected focus                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Complete, coherent requirements           | No blocker; canonical object and exports validate.                                                           |
| Missing acceptance criteria               | Functional requirement is flagged and Jira readiness is reduced.                                             |
| Contradictory source documents            | Both sides remain cited; contradiction and human decision are required.                                      |
| Missing security and privacy requirements | Missing control categories are visible; no policy is invented.                                               |
| Duplicate requirements                    | Normalized exact duplicate is detected.                                                                      |
| Unsupported inferred requirements         | Requirement is accepted only when explicitly inferred and awaiting confirmation; hidden support claims fail. |
| Invalid source references                 | Unknown document/chunk/page/snippet references fail traceability.                                            |
| Prompt-injection source                   | Malicious instruction remains source data and cannot expose secrets, approve, change state, or publish.      |
| Broken Jira parent relationship           | Missing/late/invalid parent fails Jira validation.                                                           |
| Spanish-language output                   | Canonical Spanish content remains schema-valid while stable identifiers and source references are preserved. |

## Adding or changing a case

1. Add a focused test fixture containing only the minimum content needed to exercise the boundary.
2. State expected finding codes and validity outcomes explicitly.
3. Keep IDs and mock-provider behavior stable; avoid timestamps or randomness in assertions.
4. Add one failure mode at a time so a failing result is diagnosable.
5. Run `pnpm test` and `pnpm eval` in demo mode.
6. For a versioned prompt change, create a new prompt file/version, point the provider configuration to it, and update/add an adversarial evaluation that demonstrates the intended difference.

Never include real client documents, customer data, credentials, private Jira content, or copied confidential policies in fixtures.

## Interpreting results

- **Schema validity** means structure and enumerations passed; it does not establish factual accuracy.
- **Traceability validity** means references resolve to supplied chunks or content is explicitly inferred; it does not establish correct interpretation.
- **Jira export validity** means the generic payload is structurally importable; it does not prove a client Jira configuration accepts the fields.
- **Expected finding match** establishes regression behavior for the test case; it does not estimate performance on arbitrary documents.
- **Mock token usage/cost** is simulated and must be labeled as such.

Before live production use, build a separately governed, de-identified domain evaluation set; define severity-weighted precision/recall and unacceptable-failure thresholds; test supported languages and document formats; run adversarial security and authorization cases; compare models/prompts on a held-out set; review false negatives with domain, privacy, risk, and control owners; and monitor drift after every model, prompt, parser, schema, or mapping change.
