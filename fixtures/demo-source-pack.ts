export type DemoSourceBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "bullets"; items: readonly string[] }
  | { kind: "numbered"; items: readonly string[] }
  | { kind: "callout"; label: string; text: string }
  | {
      kind: "table";
      headers: readonly string[];
      rows: readonly (readonly string[])[];
      widthsDxa: readonly number[];
    };

export type DemoSourceDefinition = {
  id: string;
  filename: string;
  documentCode: string;
  documentType: string;
  sourceType: "Business input" | "Architecture standard" | "Workshop note";
  authority: "Supporting";
  title: string;
  subtitle: string;
  preparedBy: string;
  preparedFor: string;
  date: string;
  status: string;
  sections: readonly {
    heading: string;
    blocks: readonly DemoSourceBlock[];
  }[];
};

export const DEMO_SOURCE_PACK = [
  {
    id: "src-alta-product-brief",
    filename: "alta-digital-pyme-product-brief.docx",
    documentCode: "ADP-EXP-001",
    documentType: "Product discovery brief",
    sourceType: "Business input",
    authority: "Supporting",
    title: "Alta Digital PyME: Expediente Único",
    subtitle:
      "Product discovery brief for a reusable small-business onboarding dossier",
    preparedBy: "Francisco Mendoza, Business Sponsor",
    preparedFor: "Alta Digital PyME working team",
    date: "20 July 2026",
    status: "Discovery input - decision draft",
    sections: [
      {
        heading: "1. Decision context",
        blocks: [
          {
            kind: "paragraph",
            text: "Alta Digital PyME: Expediente Único supports applicants who start a small-business account application in one channel and continue in another. The proposed capability creates one traceable dossier, shows which documents have passed the agreed checks, and avoids asking for the same evidence again while that evidence is eligible for reuse.",
          },
          {
            kind: "paragraph",
            text: "The pilot covers the BBVA mobile app for sole proprietors and Web PyME for legal representatives. A branch-assisted handoff is desirable, but the team has not decided whether it belongs in the first pilot. Credit decisioning, customer due-diligence policy design, and selection of document-analysis vendors are outside this product brief.",
          },
        ],
      },
      {
        heading: "2. Stakeholders and decision rights",
        blocks: [
          {
            kind: "table",
            headers: ["Person", "Role", "Decision right"],
            widthsDxa: [2500, 2300, 4560],
            rows: [
              [
                "Francisco Mendoza",
                "Business Sponsor",
                "Pilot outcome, funding, and business acceptance",
              ],
              [
                "Laura Ortega",
                "Product Owner",
                "Channel scope, backlog priority, and customer journey",
              ],
              [
                "Diego Salas",
                "Solution Architect",
                "Integration design and service-level targets",
              ],
              [
                "Mariana Robles",
                "Risk and Controls Lead",
                "Control requirements and exceptions requiring human review",
              ],
              [
                "Sofia Herrera",
                "Operations Lead",
                "Manual-review queue and pilot support readiness",
              ],
            ],
          },
        ],
      },
      {
        heading: "3. Applicant journeys",
        blocks: [
          {
            kind: "paragraph",
            text: "Persona A is Sofia Cardenas, owner of Taller Nopal. She starts as a sole proprietor in the mobile app, uploads identification, proof of address, and a tax-status certificate, then continues in Web PyME after a call with her accountant. She expects to see the same dossier after authenticating and should not upload a verified document again.",
          },
          {
            kind: "paragraph",
            text: "Persona B is Luis Jimenez, legal representative of Distribuidora Faro. He starts in Web PyME, uploads incorporation and representation documents, and is routed to an operations queue when one document cannot be matched automatically.",
          },
          {
            kind: "numbered",
            items: [
              "Start or resume an application after successful channel authentication.",
              "Create or retrieve one dossier_id linked to the current application_id and canonical party_key.",
              "Display required documents with a clear status: requested, uploaded, checking, verified, rejected, or expired.",
              "Reuse an eligible verified document instead of asking for another upload.",
              "Route an exception to a named operations queue and preserve a traceable decision.",
            ],
          },
        ],
      },
      {
        heading: "4. Pilot scope",
        blocks: [
          {
            kind: "table",
            headers: ["Included", "Not included"],
            widthsDxa: [4680, 4680],
            rows: [
              [
                "Mobile app intake for sole proprietors",
                "Credit scoring or account approval decisions",
              ],
              [
                "Web PyME intake for legal representatives",
                "Definition of KYC or document policy",
              ],
              [
                "Cross-channel resume after authentication",
                "Unattended approval of an exception",
              ],
              [
                "Document status, reuse, expiry, and audit events",
                "Selection of OCR, malware, or identity vendors",
              ],
              [
                "Human operations queue for unresolved checks",
                "Branch origination until the scope decision is recorded",
              ],
            ],
          },
        ],
      },
      {
        heading: "5. Measurable pilot outcomes",
        blocks: [
          {
            kind: "bullets",
            items: [
              "Reduce the duplicate-upload baseline from 42 percent to 15 percent or less for eligible pilot journeys.",
              "Complete at least 70 percent of eligible cross-channel resumes without requesting an additional copy of a verified document.",
              "Keep median resume time below 3 minutes after successful authentication.",
              "Place a dossier that needs human review in the operations queue within 5 minutes of the triggering check.",
              "Record a complete audit event for 100 percent of upload, verification, reuse, rejection, expiry, and manual-decision transitions sampled during pilot testing.",
            ],
          },
        ],
      },
      {
        heading: "6. Required dossier data",
        blocks: [
          {
            kind: "paragraph",
            text: "The functional design must use a canonical party_key from Identity Hub MX. Application logs must not contain raw tax identifiers or document content.",
          },
          {
            kind: "table",
            headers: ["Data group", "Minimum fields"],
            widthsDxa: [2400, 6960],
            rows: [
              [
                "Dossier",
                "dossier_id, application_id, party_key, applicant_type, capture_channel, created_at, last_activity_at, dossier_status",
              ],
              [
                "Document",
                "document_id, document_type, file_checksum, file_size, media_type, uploaded_at, scan_status, verification_status, verified_at, expires_at",
              ],
              [
                "Decision",
                "decision_id, decision_type, previous_status, new_status, actor_type, reason_code, decided_at, correlation_id",
              ],
              [
                "Operations",
                "case_id, queue_name, assigned_role, service_clock_started_at, resolution_code, resolved_at",
              ],
            ],
          },
        ],
      },
      {
        heading: "7. Product requirements",
        blocks: [
          {
            kind: "bullets",
            items: [
              "The solution must create one dossier_id for each application and recover the same dossier after the applicant authenticates in an eligible channel.",
              "Before requesting an upload, the solution must check whether an eligible verified document already exists in the current dossier.",
              "The solution must show why a document is reused, rejected, or expired in applicant-friendly language and a machine-readable reason code.",
              "The solution must record the capture channel, document checksum, scan outcome, verification result, timestamps, and actor for every document-state change.",
              "The solution must not approve a failed control automatically. It must route the case to an authorized human role.",
            ],
          },
        ],
      },
      {
        heading: "8. Open decisions for discovery",
        blocks: [
          {
            kind: "callout",
            label: "CONTEXT NEEDED",
            text: "The following decisions remain open and require owner confirmation before the PRD can be approved.",
          },
          {
            kind: "bullets",
            items: [
              "Does the first pilot include branch-assisted handoff, or only the mobile app and Web PyME? Owner: Laura Ortega.",
              "Does the 30-day reuse window begin at dossier creation, last upload, or verification? Owner: Mariana Robles with Laura Ortega.",
              "May legal-entity ownership documents be reused across separate applications, or only inside one application? Owner: Mariana Robles.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "src-alta-architecture-controls",
    filename: "alta-digital-pyme-architecture-controls-memo.docx",
    documentCode: "ADP-EXP-002",
    documentType: "Architecture and controls memo",
    sourceType: "Architecture standard",
    authority: "Supporting",
    title: "Expediente Único: Architecture and Controls",
    subtitle:
      "Service boundaries, non-negotiable controls, and performance targets",
    preparedBy: "Diego Salas, Solution Architect",
    preparedFor: "Laura Ortega and Mariana Robles",
    date: "20 July 2026",
    status: "Architecture review draft",
    sections: [
      {
        heading: "1. Proposed service boundary",
        blocks: [
          {
            kind: "paragraph",
            text: "The Expediente Único API owns dossier state and document metadata. It does not own authentication, the source document binary, customer due-diligence rules, or final account decisions. All source documents are untrusted inputs and are scanned before they are made available to downstream checks.",
          },
          {
            kind: "table",
            headers: ["System", "Responsibility", "Interface"],
            widthsDxa: [2600, 4300, 2460],
            rows: [
              [
                "Mobile App and Web PyME",
                "Collect applicant inputs and display dossier status",
                "HTTPS JSON API",
              ],
              [
                "Orquestador Alta PyME",
                "Coordinate application steps and request required-document rules",
                "Authenticated service API",
              ],
              [
                "Identity Hub MX",
                "Return the canonical party_key after successful authentication",
                "Authenticated lookup API",
              ],
              [
                "Expediente Único API",
                "Own dossier metadata, document state, reason codes, and audit events",
                "REST events plus HTTPS API",
              ],
              [
                "Gestor Documental PyME",
                "Store encrypted document binaries and return opaque document_id values",
                "Signed upload and download contract",
              ],
              [
                "Control KYC Sandbox",
                "Return verification outcomes for pilot testing",
                "Asynchronous event",
              ],
              [
                "Mesa Operativa PyME",
                "Resolve exceptions that require an authorized human decision",
                "Case queue",
              ],
            ],
          },
        ],
      },
      {
        heading: "2. Happy-path interaction",
        blocks: [
          {
            kind: "numbered",
            items: [
              "The channel authenticates the applicant and receives a canonical party_key from Identity Hub MX.",
              "The channel asks Expediente Único API to create or retrieve a dossier for application_id and party_key.",
              "The API returns required-document types, existing eligible document metadata, and reason codes without returning document content.",
              "For a new upload, Gestor Documental PyME scans and stores the binary, then returns document_id and file_checksum.",
              "Control KYC Sandbox emits a verification outcome. Expediente Único API records the state transition and correlation_id.",
              "A failed or indeterminate control creates a case in Mesa Operativa PyME. No model or rule approves the exception autonomously.",
            ],
          },
        ],
      },
      {
        heading: "3. Service-level objectives",
        blocks: [
          {
            kind: "table",
            headers: ["Measure", "Pilot target", "How measured"],
            widthsDxa: [3000, 2200, 4160],
            rows: [
              [
                "Create or retrieve dossier",
                "P95 at or below 1.2 seconds",
                "Server latency, excluding applicant network time",
              ],
              [
                "Start an upload",
                "P95 at or below 1.5 seconds",
                "Time to issue a signed upload contract",
              ],
              [
                "Malware scan result",
                "P95 within 60 seconds",
                "Upload complete to scan-status event",
              ],
              [
                "Operations handoff",
                "Within 5 minutes",
                "Indeterminate result to case-queue timestamp",
              ],
              [
                "API availability",
                "99.9 percent per calendar month",
                "Successful eligible requests at the service boundary",
              ],
              [
                "Sustained pilot load",
                "35 requests per second",
                "Thirty-minute test with no breached P95 target",
              ],
            ],
          },
        ],
      },
      {
        heading: "4. Non-negotiable controls for the pilot",
        blocks: [
          {
            kind: "bullets",
            items: [
              "The solution must allow only PDF, JPG, and PNG uploads, with a maximum size of 15 MB per file.",
              "Every uploaded binary must pass malware scanning before verification or human viewing.",
              "Transport must use authenticated encrypted connections and stored binaries must be encrypted at rest.",
              "Access to document content must use least-privilege roles. Every administrative read must record actor, reason, timestamp, and correlation_id.",
              "Application and operational logs must not contain document content, raw tax identifiers, authentication tokens, or signed storage links.",
              "Document integrity must be checked with a SHA-256 checksum before a stored binary is reused.",
              "A failed or indeterminate control must route to an authorized human queue. It must never become an automatic approval.",
              "The applicant must see a clear status and non-sensitive reason when a document cannot be reused.",
            ],
          },
        ],
      },
      {
        heading: "5. Data lifecycle and deliberate source tension",
        blocks: [
          {
            kind: "paragraph",
            text: "The product brief proposes a 30-day document reuse window. This memo proposes that temporary working copies be deleted within 24 hours after an application reaches a final decision, while audit metadata follows an approved record schedule that is still pending. The team must decide whether an applicant can resume during the proposed 30-day window after a final decision and which timestamp starts the reuse clock.",
          },
          {
            kind: "callout",
            label: "HUMAN DECISION REQUIRED",
            text: "Do not convert the 30-day reuse proposal or the 24-hour working-copy deletion proposal into policy. Product, risk, privacy, and records owners must resolve the lifecycle before approval.",
          },
        ],
      },
      {
        heading: "6. Failure and recovery behavior",
        blocks: [
          {
            kind: "table",
            headers: ["Condition", "Required behavior"],
            widthsDxa: [3200, 6160],
            rows: [
              [
                "Identity Hub MX unavailable",
                "Do not create an unlinked dossier. Return a retryable status and preserve the application_id.",
              ],
              [
                "Document scan unavailable",
                "Keep status as checking, prevent downstream viewing, and retry with a bounded queue policy.",
              ],
              [
                "Verification event duplicated",
                "Process idempotently using document_id and event_id, with no duplicate state transition.",
              ],
              [
                "Storage checksum mismatch",
                "Block reuse, create a control event, and route the case to human review.",
              ],
              [
                "Operations queue unavailable",
                "Retain the exception safely and alert support without exposing applicant data in the alert.",
              ],
            ],
          },
        ],
      },
    ],
  },
  {
    id: "src-alta-pilot-operations",
    filename: "alta-digital-pyme-pilot-operations-plan.docx",
    documentCode: "ADP-EXP-003",
    documentType: "Pilot operations and acceptance plan",
    sourceType: "Workshop note",
    authority: "Supporting",
    title: "Expediente Único: Pilot Operations Plan",
    subtitle:
      "Acceptance scenarios, operating model, and go-live gates",
    preparedBy: "Sofia Herrera, Operations Lead",
    preparedFor: "Francisco Mendoza and pilot working team",
    date: "20 July 2026",
    status: "Working-session output",
    sections: [
      {
        heading: "1. Pilot shape",
        blocks: [
          {
            kind: "paragraph",
            text: "The pilot runs from 9 November through 4 December 2026 with internal testers and 200 application journeys. It uses the mobile app path for sole proprietors and Web PyME for legal representatives. Operations assumes branch-originated applications are not in the pilot until Laura Ortega records a scope decision.",
          },
          {
            kind: "table",
            headers: ["Item", "Pilot definition"],
            widthsDxa: [2600, 6760],
            rows: [
              [
                "Cohort",
                "200 application journeys across the two confirmed digital channels",
              ],
              [
                "Support window",
                "Monday to Friday, 08:00 to 20:00 Mexico City time",
              ],
              [
                "Operations queue",
                "Mesa Operativa PyME - Expediente Único Pilot",
              ],
              ["First response", "15 minutes for a queued pilot exception"],
              [
                "Escalation",
                "Sofia Herrera to Mariana Robles for control decisions",
              ],
              ["Rollback owner", "Diego Salas with Laura Ortega"],
            ],
          },
        ],
      },
      {
        heading: "2. Acceptance scenarios",
        blocks: [
          {
            kind: "table",
            headers: ["ID", "Scenario", "Observable acceptance result"],
            widthsDxa: [900, 3600, 4860],
            rows: [
              [
                "AT-01",
                "Sole proprietor starts in mobile and resumes in Web PyME",
                "The authenticated applicant retrieves the same dossier_id and verified documents are not requested again.",
              ],
              [
                "AT-02",
                "Legal representative uploads a permitted 10 MB PDF",
                "The file is scanned, stored, checksummed, and moves through visible checking and verified states.",
              ],
              [
                "AT-03",
                "Applicant uploads an executable file renamed as PDF",
                "The upload is blocked, no downstream viewer can open it, and a safe control event is recorded.",
              ],
              [
                "AT-04",
                "Verification outcome is indeterminate",
                "A human-review case appears in Mesa Operativa PyME within 5 minutes and no approval is recorded.",
              ],
              [
                "AT-05",
                "A duplicate verification event arrives",
                "Exactly one state transition and one applicant-visible status change are recorded.",
              ],
              [
                "AT-06",
                "An unauthorized support user requests a document",
                "Access is denied and the attempt is audited without including document content.",
              ],
            ],
          },
        ],
      },
      {
        heading: "3. Operating responsibilities",
        blocks: [
          {
            kind: "table",
            headers: ["Activity", "Accountable", "Responsible", "Consulted"],
            widthsDxa: [3000, 2000, 2000, 2360],
            rows: [
              [
                "Approve pilot scope",
                "Francisco Mendoza",
                "Laura Ortega",
                "Mariana Robles, Diego Salas",
              ],
              [
                "Resolve document exception",
                "Sofia Herrera",
                "Authorized operations analyst",
                "Mariana Robles",
              ],
              [
                "Accept control deviation",
                "Mariana Robles",
                "Named control owner",
                "Laura Ortega, Diego Salas",
              ],
              [
                "Approve release",
                "Francisco Mendoza",
                "Laura Ortega",
                "All workstream leads",
              ],
              [
                "Execute rollback",
                "Laura Ortega",
                "Diego Salas",
                "Sofia Herrera",
              ],
            ],
          },
        ],
      },
      {
        heading: "4. Go-live gates",
        blocks: [
          {
            kind: "bullets",
            items: [
              "All six acceptance scenarios pass with retained test evidence.",
              "No open Critical finding and no unowned High finding remains.",
              "The product, risk, privacy, and records owners record the reuse-window and working-copy lifecycle decision.",
              "Role access is tested for applicant, authorized operations, support, and unauthorized users.",
              "The 35 requests-per-second load test meets the stated latency targets for 30 minutes.",
              "Operations receives a dashboard, queue runbook, safe alert examples, and rollback contact list.",
              "Francisco Mendoza approves the pilot release after the named human reviewers sign their sections.",
            ],
          },
        ],
      },
      {
        heading: "5. Stop and rollback conditions",
        blocks: [
          {
            kind: "bullets",
            items: [
              "Any document becomes visible before malware-scan success.",
              "An unauthorized role can retrieve document content.",
              "A checksum mismatch does not block document reuse.",
              "An indeterminate control result becomes approved without a human decision.",
              "More than 1 percent of sampled audit events lacks actor, timestamp, action, result, or correlation_id.",
              "The API misses its availability target or the operations queue cannot receive exceptions for 30 consecutive minutes.",
            ],
          },
        ],
      },
      {
        heading: "6. Questions to close before pilot approval",
        blocks: [
          {
            kind: "bullets",
            items: [
              "Confirm whether branch-assisted handoff is excluded from the first pilot. The operations plan assumes exclusion, while the product brief describes it as desirable.",
              "Choose the event that starts the proposed 30-day reuse clock and reconcile it with deletion of working copies after a final decision.",
              "Name the records owner who approves retention of audit metadata after temporary working copies are deleted.",
            ],
          },
        ],
      },
    ],
  },
] as const satisfies readonly DemoSourceDefinition[];

export function demoSourceSectionText(
  section: DemoSourceDefinition["sections"][number],
): string {
  return section.blocks
    .flatMap((block) => {
      if (block.kind === "paragraph") return [block.text];
      if (block.kind === "callout") return [`${block.label}: ${block.text}`];
      if (block.kind === "bullets" || block.kind === "numbered")
        return [...block.items];
      return [
        block.headers.join(" | "),
        ...block.rows.map((row) => row.join(" | ")),
      ];
    })
    .join("\n");
}

export function demoSourcePlainText(source: DemoSourceDefinition): string {
  return source.sections.map(demoSourceSectionText).join("\n");
}
