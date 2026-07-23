# Jira integration

## Supported paths

SpecBuilder keeps Jira optional. The portable path available in demo mode is a parent-first UTF-8 CSV plus canonical JSON, Jira API payload JSON, and an export manifest. A dry run validates hierarchy, required values, labels, ADF conversion, approval state, and the exact payload without contacting Jira. Direct write-back targets Jira Cloud only and is disabled by default.

No Jira Data Center write adapter is claimed. CSV remains usable for deployments whose import configuration supports the mapped fields.

## Configuration

`config/jira/jira-field-mapping-example.json` is an example, not a client mapping. Jira site configuration determines issue type names, hierarchy, field IDs, required fields, contexts, components, priorities, allowed values, and whether acceptance criteria has a custom field. Validate and version a client-specific mapping before use.

When there is no acceptance-criteria custom field, the mapping can embed acceptance criteria and other optional sections in Description. Multiline API fields are rendered as Atlassian Document Format (ADF). CSV values are UTF-8 and correctly quote commas, quotation marks, and newlines. Stable temporary IDs provide parent mapping and parents appear before children.

Server-side environment variables:

```dotenv
JIRA_WRITE_ENABLED=false
JIRA_BASE_URL=
JIRA_PROJECT_KEY=
JIRA_EMAIL=
JIRA_API_TOKEN=
```

Credentials are optional for exports and dry runs. They are never sent to the browser, stored in Prisma, logged, or included in exports.

## Export contents

The default columns are configurable and include Work item ID, Work type, Parent, Summary, Description, Priority, Component, Labels, Acceptance Criteria, Source Requirement IDs, Dependencies, Non-functional Requirements, Open Questions, and AI Review Status. `Summary` is mandatory. Every AI-generated item starts as Draft/Not approved/Not published with `ai-generated` and `human-review-required` labels; SpecBuilder does not put work into an active sprint.

The export set includes:

- `jira-import.csv`: import rows with parent-first stable IDs.
- `jira-import-manifest.json`: export timestamp, schema version, encoding, safe filename, row count, configured columns, and parent-ordering rule.
- `jira-field-mapping-example.json`: a copy/reference for adapting the import.
- Jira API payload JSON: the exact dry-run representation, with ADF for multiline fields.

## Dry run

1. Start from a schema-valid backlog derived from one canonical PRD version.
2. Resolve the target project and configured hierarchy.
3. Validate non-empty summaries, work types, required fields, allowed mapping values, parent existence, and parent-first order.
4. Validate draft/human-review labels and the approval/publication state.
5. Render the exact ADF payload in stable parent-first order.
6. Return the payload and validation findings. No credentials are required and no external write is made; the publication request supplies its separately confirmed idempotency reference.

## Controlled Jira Cloud publication

Publication is rejected unless all of these gates pass:

1. `JIRA_WRITE_ENABLED=true` and all Jira variables are present server-side.
2. The exact PRD artifact is human-approved and has no unoverridden Critical finding.
3. The user has reviewed a current successful dry run and the exact target/payload.
4. An authorized human provides a separate second confirmation immediately before the write.
5. The adapter validates the target project and create metadata (or equivalent field metadata).
6. The idempotency key is new or resolves to the existing recorded attempt with the same payload.

The adapter creates parents before children and sends no more than 50 work items per batch. It records the Jira ID/key and result for every attempted item. A partial failure remains partial: successful keys are retained, failed items show safe error details, and an operator reconciles uncertain outcomes before retrying. The adapter never transitions created items beyond Jira's default created state.

Every attempt writes an audit event with correlation ID, target project, artifact version, payload hash, confirmation actor, result, and returned identifiers. It never records the API token or raw sensitive source content.

## Client onboarding checklist

- Confirm Jira Cloud and approved network path.
- Create a least-privilege service account restricted to the intended projects and issue types.
- Resolve project, issue type, hierarchy, field, context, required-value, component, and priority metadata in a non-production Jira project.
- Decide how acceptance criteria and source requirement IDs are represented.
- Confirm data classification and which PRD/backlog fields may leave SpecBuilder.
- Exercise success, validation failure, rate limit, timeout, partial failure, acknowledgement uncertainty, idempotent retry, and parent failure.
- Establish access review, token rotation, audit monitoring, reconciliation, and rollback/manual cleanup procedures.

The POC adapter and mock tests do not constitute a live Jira acceptance test. A configured sandbox test is required before enabling any real project.
