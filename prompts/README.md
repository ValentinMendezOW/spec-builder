# Versioned model prompts

Each file is a complete server-side system prompt. Application code records the filename/version and SHA-256 hash with every model call. Prompt changes require a new versioned file plus an evaluation or test update; released files are not edited in place.

Retrieved text is inserted only into a clearly delimited untrusted-data field in the user message. It is never concatenated into system instructions. The application supplies the strict output schema separately through the provider contract and validates the returned object before persistence.

| Workflow step           | Prompt                     |
| ----------------------- | -------------------------- |
| Intake/readiness        | `readiness-v2.md`          |
| Canonical PRD authoring | `prd-authoring-v1.md`      |
| Independent review      | `independent-review-v1.md` |
| Targeted revision       | `targeted-revision-v1.md`  |
| Jira backlog derivation | `jira-backlog-v1.md`       |
