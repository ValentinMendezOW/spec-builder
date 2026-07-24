# Assumptions and limitations

## Assumptions

- The proof of concept runs as one trusted local developer process with Node.js 22+, pnpm, and a writable SQLite location.
- Use the bundled seed inputs for presentations. Do not load customer data, employee data, credentials, confidential standards, or proprietary brand assets into the local proof of concept.
- A human business, product, architecture, privacy, security, risk, or control owner remains accountable for decisions in their discipline.
- Included sources have been lawfully obtained and the user is permitted to process them. Source authority selected in the UI is a human assertion, not independently verified by SpecBuilder.
- PDF inputs contain extractable text. Users provide separately verified text for scanned documents.
- Jira field mappings and allowed values are client-specific and are validated before any enabled publication.
- Cost calculations use the checked-in pricing configuration and are estimates only.

## POC limitations

- **Identity and authorization:** the persona selector demonstrates workflow roles but is not authentication or an enforcement boundary. There is no SSO, authoritative user directory, tenant isolation, or production RBAC.
- **Data protection:** local SQLite and local exports are not encrypted by the application. The POC is unsuitable for sensitive production documents without managed encryption, access control, classification, retention, deletion, backup, and residency controls.
- **Concurrency and scale:** SQLite and in-process orchestration target a single-instance demo. They do not provide distributed locking, queue durability, high availability, or multi-region operation.
- **Database portability:** the domain model is portable, but PostgreSQL requires changing the Prisma provider, creating/reviewing PostgreSQL migrations, moving data, and rerunning tests. Changing only `DATABASE_URL` is not enough.
- **File safety:** extension/MIME/size/name validation and server-side extraction reduce risk but do not replace malware scanning, content disarm/reconstruction, magic-byte inspection, or sandboxed parsers. OCR is not implemented.
- **Extraction quality:** PDF page numbers are retained only where the parser can establish them; DOCX and plain-text pagination is unavailable. Tables, tracked changes, embedded objects, and complex layouts may lose structure.
- **Model quality:** schema validity and review scores do not prove factual accuracy, completeness, compliance, feasibility, or unbiased output. Prompt injection can influence wording even though it cannot directly gain workflow or tool authority.
- **Demo provider:** mock output and token data are deterministic simulations. They do not predict live-model quality, latency, token use, price, rate limits, or availability.
- **Live provider:** model availability and behavior depend on the configured account and vendor. Only bounded structured calls are implemented; there is no provider failover, durable job queue, or production circuit breaker.
- **Human editing:** editing is a constrained PRD workspace, not collaborative Microsoft Word editing. Concurrent merge/conflict handling, comments, tracked changes, and document coauthoring are out of scope.
- **Localization:** canonical English and Spanish output are exercised, but the complete interface and every export nuance are not professionally localized or legally reviewed.
- **Jira:** generic CSV and dry run are the dependable POC paths. Direct Jira Cloud publication requires a configured sandbox/client mapping and has not been accepted against every Jira configuration. Jira Data Center write-back and two-way synchronization are out of scope.
- **Approvals:** service-layer rules protect the local workflow, but the demo actor identity is self-selected. Production requires authoritative identity, segregation of duties, revocation/expiry policy, and database/service authorization.
- **Version immutability:** application services treat versions and audit events as append-only. Production should add database-role restrictions and tamper-evident archival.
- **Pricing:** `config/model-pricing/model-pricing-v1.json` is a dated reference snapshot. Verify current vendor pricing; unknown models show cost unavailable rather than silently using a substitute price.
- **Exports:** generated documents are untrusted drafts until a human approves the exact canonical version. DOCX/HTML rendering is practical rather than a full corporate publishing system.
- **Operations:** local logging, backup, recovery, deletion, monitoring, and incident procedures are developer-oriented, not enterprise operating controls.

## Explicitly out of scope

Fine-tuning; training on historical client data; autonomous stakeholder decisions, approval, sprint planning, or control design; Confluence integration; enterprise OCR; full Word collaboration; full two-way Jira synchronization; Jira Data Center writes; enterprise SSO; production malware scanning; a vector database or multi-agent platform; and deployment into client infrastructure.

## Production decisions still required

Choose an approved hosting/data region and model-provider policy; complete security/privacy/legal/control reviews; implement SSO/RBAC and tenancy; move to managed PostgreSQL and object storage; sandbox and scan ingestion; establish secret/egress/logging/retention/backup/recovery controls; validate quality on a governed domain dataset; approve model/prompt/pricing/config changes; and certify Jira integration in a non-production client environment before enabling writes.
