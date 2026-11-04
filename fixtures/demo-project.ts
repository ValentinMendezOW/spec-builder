import { createHash } from "node:crypto";
import {
  CanonicalProjectSchema,
  type CanonicalProject,
  type PRDDocument,
  type PRDSection,
  type Requirement,
  type SourceDocument,
  type SourceReference,
} from "@/lib/schemas";
import {
  activeTemplateId,
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
} from "@/lib/product-scope";
import brdStandardTemplate from "@/config/templates/brd-standard-v1.json";
import {
  DEMO_SOURCE_PACK,
  demoSourcePlainText,
  demoSourceSectionText,
} from "./demo-source-pack";

const PROJECT_ID = "project-demo-expediente-unico";
const RUN_ID = "run-demo-001";
const CREATED_AT = "2026-01-15T15:00:00.000Z";
const SOURCE_CREATED_AT = "2026-01-15T15:02:00.000Z";
function createSources(): SourceDocument[] {
  return DEMO_SOURCE_PACK.map((source) => {
    const plainText = demoSourcePlainText(source);
    const checksum = createHash("sha256")
      .update(source.sections.map(demoSourceSectionText).join(""))
      .digest("hex");
    return {
      documentId: source.id,
      projectId: PROJECT_ID,
      filename: source.filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
      sizeBytes: new TextEncoder().encode(plainText).length,
      checksum,
      preview: plainText.slice(0, 277),
      sourceType: source.sourceType,
      authority: source.authority,
      included: true,
      extractionStatus: "Extracted",
      warnings: [],
      chunks: source.sections.map((section, index) => {
        const text = demoSourceSectionText(section);
        return {
          chunkId: `${source.id}-chunk-${String(index + 1).padStart(3, "0")}`,
          documentId: source.id,
          ordinal: index,
          text,
          shortPreview: text.slice(0, 277),
          pageNumber: null,
          sectionHeading: section.heading,
          checksum,
        };
      }),
      createdAt: SOURCE_CREATED_AT,
    };
  });
}

const SOURCES = createSources();

const LEGACY_REFERENCE_ALIASES: Record<
  string,
  { sourceId: string; evidence: string }
> = {
  "src-workshop": {
    sourceId: "src-alta-product-brief",
    evidence: "The solution must create one dossier_id for each application",
  },
  "src-objective": {
    sourceId: "src-alta-product-brief",
    evidence:
      "Reduce the duplicate-upload baseline from 42 percent to 15 percent or less",
  },
  "src-requirements": {
    sourceId: "src-alta-product-brief",
    evidence: "Before requesting an upload",
  },
  "src-security": {
    sourceId: "src-alta-architecture-controls",
    evidence: "Access to document content must use least-privilege roles",
  },
  "src-architecture": {
    sourceId: "src-alta-architecture-controls",
    evidence:
      "The Expediente Único API owns dossier state and document metadata",
  },
  "src-technology": {
    sourceId: "src-alta-architecture-controls",
    evidence:
      "Application and operational logs must not contain document content",
  },
  "src-jira": {
    sourceId: "src-alta-pilot-operations",
    evidence: "Sole proprietor starts in mobile and resumes in Web PyME",
  },
  "src-privacy": {
    sourceId: "src-alta-architecture-controls",
    evidence: "The product brief proposes a 30-day document reuse window",
  },
};

function ref(sourceId: string, evidence: string): SourceReference {
  const alias = LEGACY_REFERENCE_ALIASES[sourceId];
  const resolvedSourceId = alias?.sourceId ?? sourceId;
  const resolvedEvidence = alias?.evidence ?? evidence;
  const source = SOURCES.find(
    (candidate) => candidate.documentId === resolvedSourceId,
  );
  if (!source) throw new Error(`Unknown demo source: ${resolvedSourceId}`);
  const normalizedEvidence = resolvedEvidence.toLowerCase();
  const chunk = source.chunks.find((candidate) =>
    candidate.text.toLowerCase().includes(normalizedEvidence),
  );
  if (!chunk)
    throw new Error(
      `Evidence is missing from ${resolvedSourceId}: ${resolvedEvidence}`,
    );
  return {
    documentId: source.documentId,
    chunkId: chunk.chunkId,
    pageNumber: null,
    sectionHeading: chunk.sectionHeading,
    shortEvidenceSnippet: resolvedEvidence,
    sourceAuthority: source.authority,
  };
}

const acceptanceCriterion = (
  id: string,
  statement: string,
  given: string | null,
  when: string | null,
  then: string | null,
) => ({
  criterionId: id,
  statement,
  given,
  when,
  then,
  reviewStatus: "Draft" as const,
});

const REQUIREMENTS: Requirement[] = [
  {
    requirementId: "REQ-FUN-001",
    category: "Functional",
    title: "Capture explicit consent",
    requirementStatement:
      "The solution must capture an explicit customer consent choice before completing digital onboarding.",
    rationale:
      "An explicit choice provides clear evidence and reduces consent disputes.",
    priority: "Critical",
    status: "Confirmed",
    owner: "Product Owner",
    sourceReferences: [
      ref("src-workshop", "must capture explicit customer consent"),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-001-01",
        "Given an unanswered consent request, when the customer submits onboarding, then the solution requires an explicit accept or decline choice.",
        "An unanswered consent request",
        "The customer submits onboarding",
        "An explicit accept or decline choice is required",
      ),
    ],
    dependencies: [],
    relatedRisks: ["risk-evidence"],
    openQuestions: [],
    proposedJiraGrouping: "Consent capture",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-DAT-001",
    category: "Data",
    title: "Record consent evidence",
    requirementStatement:
      "The solution must record the consent-text version, timestamp, channel, customer identifier, and submitted choice for each consent event.",
    rationale: "Versioned evidence supports later investigation and audit.",
    priority: "Critical",
    status: "Confirmed",
    owner: "Data Owner",
    sourceReferences: [
      ref("src-workshop", "record timestamp and channel"),
      ref(
        "src-requirements",
        "Record the consent-text version shown to the customer",
      ),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-DAT-001-01",
        "Given a submitted choice, when the event is stored, then all defined evidence fields are persisted together.",
        "A submitted choice",
        "The event is stored",
        "All defined evidence fields are persisted together",
      ),
    ],
    dependencies: ["dep-identity"],
    relatedRisks: ["risk-evidence"],
    openQuestions: [],
    proposedJiraGrouping: "Consent evidence",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-FUN-002",
    category: "Functional",
    title: "Withdraw consent",
    requirementStatement:
      "The solution must allow a customer to withdraw an active consent and show the resulting current state.",
    rationale:
      "Customers need an understandable way to change their consent choice.",
    priority: "High",
    status: "Confirmed",
    owner: "Product Owner",
    sourceReferences: [
      ref("src-requirements", "Allow withdrawal of active consent"),
      ref("src-privacy", "Customers can withdraw consent"),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-002-01",
        "Given active consent, when the customer confirms withdrawal, then the current state becomes withdrawn and prior evidence remains unchanged.",
        "Active consent",
        "The customer confirms withdrawal",
        "The current state becomes withdrawn and prior evidence remains unchanged",
      ),
    ],
    dependencies: [],
    relatedRisks: [],
    openQuestions: [],
    proposedJiraGrouping: "Consent lifecycle",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-DAT-002",
    category: "Data",
    title: "Retain auditable history",
    requirementStatement:
      "The solution must preserve an append-only history of consent and withdrawal events for the approved retention period.",
    rationale:
      "Audit evidence must remain available without rewriting prior events.",
    priority: "Critical",
    status: "Unresolved",
    owner: "Data Owner",
    sourceReferences: [
      ref("src-requirements", "Keep consent history for five years"),
      ref("src-security", "retain consent evidence for seven years"),
      ref("src-privacy", "historical evidence required for audit"),
    ],
    inference: false,
    confidenceLabel: "Low",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-DAT-002-01",
        "Given an existing consent event, when a later event is recorded, then the prior event remains immutable and queryable.",
        "An existing consent event",
        "A later event is recorded",
        "The prior event remains immutable and queryable",
      ),
    ],
    dependencies: [],
    relatedRisks: ["risk-retention"],
    openQuestions: ["oq-retention"],
    proposedJiraGrouping: "Consent evidence",
    reviewStatus: "Needs review",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-INT-001",
    category: "Integration",
    title: "Resolve customer identity",
    requirementStatement:
      "The solution must integrate with the approved identity service to associate consent events with a stable customer identifier.",
    rationale: "Stable identity linkage prevents fragmented consent records.",
    priority: "High",
    status: "Confirmed",
    owner: "Solutions Architect",
    sourceReferences: [
      ref(
        "src-architecture",
        "integrates with the approved enterprise identity service",
      ),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-INT-001-01",
        "Given an authenticated customer, when consent is recorded, then the approved identity service identifier is linked without logging identity tokens.",
        "An authenticated customer",
        "Consent is recorded",
        "The stable identifier is linked without logging identity tokens",
      ),
    ],
    dependencies: ["dep-identity"],
    relatedRisks: [],
    openQuestions: [],
    proposedJiraGrouping: "Platform integration",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-OBS-001",
    category: "Observability",
    title: "Generate safe operational telemetry",
    requirementStatement:
      "The solution must emit correlated operational logs and health telemetry without including consent text or customer secrets.",
    rationale:
      "Operations need diagnostic signals that do not create a new data-exposure path.",
    priority: "High",
    status: "Confirmed",
    owner: "Tech Lead",
    sourceReferences: [
      ref(
        "src-technology",
        "emit structured operational logs with correlation identifiers",
      ),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-OBS-001-01",
        "Given a consent API request, when it completes, then a correlated outcome event is emitted without customer secrets or consent text.",
        "A consent API request",
        "It completes",
        "A safe correlated outcome event is emitted",
      ),
    ],
    dependencies: [],
    relatedRisks: ["risk-logging"],
    openQuestions: [],
    proposedJiraGrouping: "Platform controls",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-SEC-001",
    category: "Security",
    title: "Restrict consent record access",
    requirementStatement:
      "The solution must enforce least-privilege access to consent records and audit every administrative read.",
    rationale: "Consent history is sensitive and access must be attributable.",
    priority: "Critical",
    status: "Confirmed",
    owner: "Security Owner",
    sourceReferences: [
      ref("src-security", "restrict consent records by least-privilege roles"),
    ],
    inference: false,
    confidenceLabel: "High",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-SEC-001-01",
        "Given a user without the consent-reader role, when consent history is requested, then access is denied and the attempt is audited.",
        "A user without the consent-reader role",
        "Consent history is requested",
        "Access is denied and the attempt is audited",
      ),
    ],
    dependencies: [],
    relatedRisks: ["risk-access"],
    openQuestions: [],
    proposedJiraGrouping: "Platform controls",
    reviewStatus: "Reviewed",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-FUN-003",
    category: "Functional",
    title: "Support confirmed channels",
    requirementStatement:
      "The solution must capture consent consistently on web and mobile; assisted-channel coverage remains subject to confirmation.",
    rationale:
      "A consistent choice is needed across the confirmed digital channels.",
    priority: "High",
    status: "Unresolved",
    owner: "Product Owner",
    sourceReferences: [
      ref(
        "src-requirements",
        "Channel scope is web and mobile, with assisted channels to be decided",
      ),
    ],
    inference: false,
    confidenceLabel: "Medium",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-003-01",
        "Consent is stored.",
        null,
        null,
        null,
      ),
    ],
    dependencies: [],
    relatedRisks: [],
    openQuestions: ["oq-channel"],
    proposedJiraGrouping: "Consent capture",
    reviewStatus: "Needs review",
    humanApprovalStatus: "Not approved",
  },
  {
    requirementId: "REQ-FUN-004",
    category: "Functional",
    title: "Notify customers of consent changes",
    requirementStatement:
      "The solution must propose a customer notification after consent withdrawal, subject to stakeholder confirmation.",
    rationale:
      "A notification may reduce uncertainty, but no source currently requires it.",
    priority: "Low",
    status: "Unresolved",
    owner: null,
    sourceReferences: [],
    inference: true,
    confidenceLabel: "Low",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-004-01",
        "Given a confirmed notification policy, when consent is withdrawn, then the configured confirmation is sent once.",
        "A confirmed notification policy",
        "Consent is withdrawn",
        "The configured confirmation is sent once",
      ),
    ],
    dependencies: [],
    relatedRisks: [],
    openQuestions: ["oq-notification"],
    proposedJiraGrouping: "Consent lifecycle",
    reviewStatus: "Needs review",
    humanApprovalStatus: "Not approved",
  },
];

const requirementOverrides: Record<string, Partial<Requirement>> = {
  "REQ-FUN-001": {
    title: "Create and resume one dossier",
    requirementStatement:
      "The solution must create one dossier_id for each application and recover the same dossier after the applicant authenticates in an eligible channel.",
    rationale:
      "A stable dossier prevents duplicate work when an applicant changes channel.",
    sourceReferences: [
      ref(
        "src-alta-product-brief",
        "The solution must create one dossier_id for each application and recover the same dossier after the applicant authenticates in an eligible channel.",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-001-01",
        "Given an authenticated eligible applicant with an existing application, when the applicant resumes in another supported channel, then the same dossier_id and current document statuses are returned.",
        "An authenticated eligible applicant with an existing application",
        "The applicant resumes in another supported channel",
        "The same dossier_id and current document statuses are returned",
      ),
    ],
    proposedJiraGrouping: "Cross-channel dossier",
    relatedRisks: ["risk-evidence"],
  },
  "REQ-DAT-001": {
    title: "Record dossier evidence metadata",
    requirementStatement:
      "The solution must record application_id, dossier_id, party_key, document type, SHA-256 checksum, scan result, verification result, capture channel, timestamps, actor, and correlation_id for every document-state change.",
    rationale:
      "Complete metadata supports traceability without copying document content into operational logs.",
    sourceReferences: [
      ref(
        "src-alta-product-brief",
        "The solution must record the capture channel, document checksum, scan outcome, verification result, timestamps, and actor for every document-state change.",
      ),
      ref(
        "src-alta-architecture-controls",
        "Expediente Único API records the state transition and correlation_id.",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-DAT-001-01",
        "Given a document-state change, when it is committed, then the required identifiers, outcome, actor, timestamps, and correlation_id are stored atomically without document content in logs.",
        "A document-state change",
        "It is committed",
        "Required evidence metadata is stored atomically without document content in logs",
      ),
    ],
    proposedJiraGrouping: "Dossier evidence",
    dependencies: ["dep-identity"],
    relatedRisks: ["risk-evidence"],
  },
  "REQ-FUN-002": {
    title: "Reuse an eligible verified document",
    requirementStatement:
      "Before requesting an upload, the solution must reuse an eligible verified document in the current dossier and explain the reuse status to the applicant.",
    rationale:
      "Document reuse reduces friction without bypassing document or control checks.",
    sourceReferences: [
      ref(
        "src-alta-product-brief",
        "Before requesting an upload, the solution must check whether an eligible verified document already exists in the current dossier.",
      ),
      ref(
        "src-alta-pilot-operations",
        "verified documents are not requested again",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-002-01",
        "Given an eligible verified document in the current dossier, when the applicant reaches the corresponding requirement, then the document is reused and no duplicate upload is requested.",
        "An eligible verified document in the current dossier",
        "The applicant reaches the corresponding requirement",
        "The document is reused and no duplicate upload is requested",
      ),
    ],
    proposedJiraGrouping: "Document reuse",
    relatedRisks: [],
  },
  "REQ-DAT-002": {
    title: "Resolve the dossier lifecycle",
    requirementStatement:
      "The solution must delete temporary working copies and expire reuse eligibility according to one human-approved lifecycle decision before pilot release.",
    rationale:
      "The source pack intentionally conflicts on reuse and post-decision deletion timing.",
    status: "Unresolved",
    confidenceLabel: "Low",
    sourceReferences: [
      ref(
        "src-alta-product-brief",
        "Does the 30-day reuse window begin at dossier creation, last upload, or verification?",
      ),
      ref(
        "src-alta-architecture-controls",
        "temporary working copies be deleted within 24 hours after an application reaches a final decision",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-DAT-002-01",
        "Given an approved lifecycle decision, when the configured reuse or deletion boundary is reached, then the working copy becomes unavailable while required audit metadata remains traceable.",
        "An approved lifecycle decision",
        "The configured reuse or deletion boundary is reached",
        "The working copy becomes unavailable while required audit metadata remains traceable",
      ),
    ],
    proposedJiraGrouping: "Dossier lifecycle",
    relatedRisks: ["risk-retention"],
    openQuestions: ["oq-retention"],
  },
  "REQ-INT-001": {
    title: "Resolve identity and document state",
    requirementStatement:
      "The solution must integrate with Identity Hub MX, Orquestador Alta PyME, Gestor Documental PyME, and Control KYC Sandbox using authenticated contracts and stable identifiers.",
    rationale:
      "Clear service boundaries prevent the dossier from owning authentication, binaries, or final decisions.",
    sourceReferences: [
      ref(
        "src-alta-architecture-controls",
        "The Expediente Único API owns dossier state and document metadata.",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-INT-001-01",
        "Given a successfully authenticated application, when a dossier is created or retrieved, then the canonical party_key is linked without logging authentication tokens or raw tax identifiers.",
        "A successfully authenticated application",
        "A dossier is created or retrieved",
        "The canonical party_key is linked without logging authentication tokens or raw tax identifiers",
      ),
    ],
    proposedJiraGrouping: "Platform integration",
    dependencies: ["dep-identity"],
    relatedRisks: [],
  },
  "REQ-OBS-001": {
    title: "Generate safe operational telemetry",
    requirementStatement:
      "The solution must emit correlated health, latency, scan, verification, queue, and failure telemetry without document content, raw tax identifiers, tokens, or signed storage links.",
    rationale:
      "Operations needs measurable service signals without creating another sensitive-data path.",
    sourceReferences: [
      ref(
        "src-alta-architecture-controls",
        "Application and operational logs must not contain document content, raw tax identifiers, authentication tokens, or signed storage links.",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-OBS-001-01",
        "Given a dossier API request, when it completes, then a correlated outcome and latency event is emitted with allowlisted fields only.",
        "A dossier API request",
        "It completes",
        "A correlated outcome and latency event is emitted with allowlisted fields only",
      ),
    ],
    proposedJiraGrouping: "Platform controls",
    relatedRisks: ["risk-logging"],
  },
  "REQ-SEC-001": {
    title: "Scan and restrict document access",
    requirementStatement:
      "The solution must block unscanned or checksum-mismatched documents, enforce least-privilege content access, and audit every administrative read and denial.",
    rationale:
      "Uploaded files are untrusted and document content requires attributable access.",
    sourceReferences: [
      ref(
        "src-alta-architecture-controls",
        "Every uploaded binary must pass malware scanning before verification or human viewing.",
      ),
      ref(
        "src-alta-architecture-controls",
        "Access to document content must use least-privilege roles.",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-SEC-001-01",
        "Given an unscanned file, checksum mismatch, or unauthorized role, when document content is requested, then access is denied and a safe attributable control event is recorded.",
        "An unscanned file, checksum mismatch, or unauthorized role",
        "Document content is requested",
        "Access is denied and a safe attributable control event is recorded",
      ),
    ],
    proposedJiraGrouping: "Platform controls",
    relatedRisks: ["risk-access"],
  },
  "REQ-FUN-003": {
    title: "Support the confirmed pilot channels",
    requirementStatement:
      "The solution must support the mobile app path for sole proprietors and Web PyME for legal representatives; branch-assisted handoff remains subject to human confirmation.",
    rationale:
      "The operations plan assumes branch exclusion while the product brief describes branch handoff as desirable.",
    status: "Unresolved",
    confidenceLabel: "Medium",
    sourceReferences: [
      ref(
        "src-alta-pilot-operations",
        "Operations assumes branch-originated applications are not in the pilot",
      ),
    ],
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-003-01",
        "The dossier is available.",
        null,
        null,
        null,
      ),
    ],
    proposedJiraGrouping: "Cross-channel dossier",
    openQuestions: ["oq-channel"],
    relatedRisks: [],
  },
  "REQ-FUN-004": {
    title: "Notify applicants before document expiry",
    requirementStatement:
      "The solution must propose a reminder before a reusable document expires, subject to Product Owner confirmation.",
    rationale: "A reminder may reduce abandonment, but no source requires it.",
    sourceReferences: [],
    inference: true,
    confidenceLabel: "Low",
    status: "Unresolved",
    acceptanceCriteria: [
      acceptanceCriterion(
        "AC-FUN-004-01",
        "Given a confirmed reminder policy, when a reusable document approaches expiry, then the configured reminder is sent once through an approved channel.",
        "A confirmed reminder policy",
        "A reusable document approaches expiry",
        "The configured reminder is sent once through an approved channel",
      ),
    ],
    proposedJiraGrouping: "Document reuse",
    openQuestions: ["oq-notification"],
    relatedRisks: [],
  },
};

for (const requirement of REQUIREMENTS) {
  Object.assign(requirement, requirementOverrides[requirement.requirementId]);
}

const SECTION_TITLES = [
  "Document metadata and version",
  "Executive summary",
  "Problem statement",
  "Opportunity and business rationale",
  "Objectives and measurable outcomes",
  "Non-goals",
  "In-scope items",
  "Out-of-scope items",
  "Stakeholders and responsibilities",
  "Personas or user groups",
  "User journeys",
  "Assumptions",
  "Constraints",
  "Functional requirements",
  "Non-functional requirements",
  "Data requirements",
  "Integration requirements",
  "Architecture and technology context",
  "Security, privacy, and control requirements",
  "Dependencies",
  "Risks and mitigations",
  "Acceptance and release criteria",
  "Open questions",
  "Decision log",
  "Glossary",
  "Source appendix",
] as const;

const BRD_DEMO_CONTENT: Record<string, string> = {
  "document-control-and-version":
    "Alta Digital PyME: Expediente Unico BRD version 0.1. Business owner: Francisco Mendoza. Product Owner: Laura Ortega. Named reviewer: Mariana Lopez, Domain SME.",
  "executive-summary":
    "Alta Digital PyME will give sole proprietors and legal representatives one traceable onboarding dossier across the mobile app and Web PyME, reducing duplicate uploads while preserving human control decisions.",
  "business-problem-and-rationale":
    "Applicants repeat document uploads when moving between channels, while operations teams lack one consistent view of dossier status and exception ownership.",
  "objectives-and-success-measures":
    "Reduce eligible duplicate uploads from 42 percent to 15 percent or less, complete at least 70 percent of eligible resumes without another verified-document upload, and keep median resume time below three minutes.",
  scope:
    "The pilot includes mobile intake for sole proprietors, Web PyME intake for legal representatives, cross-channel resume, document status and reuse, and human exception routing through Identity Hub MX and the Dossier API.",
  "out-of-scope":
    "Credit decisions, KYC policy design, vendor selection, branch origination, downstream architecture documents, code, epics, and user stories are outside the pilot BRD.",
  "stakeholders-and-signoff":
    "Francisco Mendoza owns business acceptance, Laura Ortega owns channel scope, Mariana Lopez performs Domain Quality Guide review, and Diego Salas owns the integration context.",
  "business-actors":
    "The primary actors are sole proprietors using the mobile app, legal representatives using Web PyME, authorized operations analysts, product owners, and control reviewers.",
  "current-state":
    "Today an applicant who changes channel may be asked for the same evidence again, and an unresolved document check requires manual coordination without one shared dossier status.",
  "business-process-journeys":
    "An authenticated applicant starts or resumes an application, retrieves the same dossier, uploads only missing evidence, sees document status, and is routed to an authorized human when a check is indeterminate.",
  "business-requirements":
    "The accepted requirement catalogue defines dossier recovery, eligible document reuse, visible status and reason codes, complete audit events, and human routing for failed or indeterminate controls.",
  "business-rules":
    "Verified evidence may be reused only when the configured eligibility conditions are met. A failed or indeterminate control must never become approved without an authorized human decision.",
  "service-requirements":
    "The pilot requires a three-minute median resume time, five-minute operations routing for review cases, weekday support from 08:00 to 20:00 Mexico City time, and observable audit and queue health.",
  "data-requirements":
    "The dossier records application, party, document, decision, channel, checksum, status, actor, timestamp, reason code, and correlation identifiers without writing raw tax identifiers or document content to logs.",
  "systems-and-integrations":
    "Identity Hub MX provides the canonical party key through a read-only test tenant. The Dossier API owns cross-channel application state through a read-write sandbox interface.",
  "security-privacy-regulatory-controls":
    "Document access uses least-privilege roles, binaries remain unavailable until malware scanning succeeds, sensitive content stays out of logs, and control exceptions require named human review.",
  "dependencies-and-constraints":
    "The pilot depends on Identity Hub MX test access, the Dossier API sandbox, approved document-status rules, named operations roles, and owner confirmation of the document reuse window.",
  "risks-and-mitigations":
    "Key risks are duplicate dossier creation, unauthorized document access, incorrect reuse, unavailable scanning, and unowned exceptions. Correlation keys, role tests, bounded retries, and human queues mitigate them.",
  "business-acceptance-criteria":
    "The six pilot scenarios must pass with retained evidence, every accepted requirement must trace to a source, no open critical finding may remain, and Mariana Lopez must confirm the Quality Guide threshold before sign-off.",
  "assumptions-open-questions-decisions":
    "Branch-assisted handoff remains outside the first pilot pending owner confirmation. The event that starts the reuse window and the records owner for retained audit metadata remain visible decisions.",
  glossary:
    "Dossier means the cross-channel onboarding record. Party key means the canonical customer identifier from Identity Hub MX. Web PyME means the business-banking web channel.",
  "source-traceability-appendix":
    "The BRD traces its statements to the Alta Digital PyME product brief, systems and controls memo, pilot operations plan, reference BRD, Domain Quality Guide, glossary, and control references.",
};

function sectionId(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function createSections(): PRDSection[] {
  const refs = [ref("src-objective", "Reduce onboarding consent disputes")];
  const definitions = downstreamDeliveryEnabled
    ? SECTION_TITLES.map((title, order) => ({
        id: sectionId(title),
        title,
        order,
        requirementLevel: order < 24 ? "required" : "recommended",
      }))
    : brdStandardTemplate.sections;
  return definitions.map((definition, index) => {
    const title = definition.title;
    const normalizedTitle = title.toLowerCase();
    const category = normalizedTitle.includes("non-functional")
      ? "Non-functional"
      : normalizedTitle.includes("functional requirements")
        ? "Functional"
        : normalizedTitle.startsWith("data")
          ? "Data"
          : normalizedTitle.includes("integration")
            ? "Integration"
            : normalizedTitle.startsWith("security")
              ? "Security"
              : null;
    return {
      sectionId: definition.id,
      title,
      order: index,
      requirementLevel:
        definition.requirementLevel === "optional"
          ? "Optional"
          : definition.requirementLevel === "recommended"
            ? "Recommended"
            : "Required",
      status: "Complete",
      content:
        BRD_DEMO_CONTENT[definition.id] ??
        `${title} for the Alta Digital PyME: Expediente Unico pilot.`,
      requirementIds: category
        ? REQUIREMENTS.filter((requirement) =>
            category === "Security"
              ? ["Security", "Privacy", "Regulatory or control"].includes(
                  requirement.category,
                )
              : requirement.category === category,
          ).map((requirement) => requirement.requirementId)
        : [],
      sourceReferences: refs,
    };
  });
}

function createPrd(): PRDDocument {
  return {
    documentId: "prd-demo-consent",
    projectId: PROJECT_ID,
    title: visibleArtifactTitle(
      downstreamDeliveryEnabled
        ? "Digital Onboarding Consent Management PRD"
        : "Alta Digital PyME: Expediente Unico BRD",
    ),
    version: "0.1",
    status: "Human review required",
    language: "English",
    templateId: activeTemplateId,
    promptVersion: downstreamDeliveryEnabled
      ? "prd-authoring-v1"
      : "brd-authoring-v3",
    generatedBy: "MockModelProvider (deterministic demo)",
    createdAt: "2026-01-15T15:20:00.000Z",
    updatedAt: "2026-01-15T15:20:00.000Z",
    sections: createSections(),
    objectives: [
      {
        objectiveId: "obj-disputes",
        statement:
          "Reduce duplicate document uploads while preserving traceable human control decisions.",
        successMeasure:
          "Reduce eligible duplicate uploads from 42 percent to 15 percent or less during the pilot.",
        sourceReferences: [
          ref("src-objective", "Reduce onboarding consent disputes"),
        ],
      },
    ],
    stakeholders: [
      {
        stakeholderId: "stakeholder-product-owner",
        name: "Laura Ortega",
        role: "Product Owner",
        responsibilities: [
          "Confirm channel scope",
          "Approve business requirements",
        ],
        decisionAuthority: "Business scope and outcomes",
      },
      {
        stakeholderId: "stakeholder-architect",
        name: "Solutions Architect",
        role: "Solutions Architect",
        responsibilities: ["Review integration and technology context"],
        decisionAuthority: "Architecture recommendations",
      },
    ],
    userJourneys: [
      {
        journeyId: "journey-capture",
        name: "Record onboarding consent",
        actor: "Prospective customer",
        trigger: "The customer reaches the consent step in digital onboarding.",
        steps: [
          "Read versioned consent text",
          "Choose accept or decline",
          "Submit the choice",
          "View confirmation",
        ],
        outcome: "The current state and auditable evidence are recorded.",
        sourceReferences: [
          ref("src-workshop", "capture explicit customer consent"),
        ],
      },
    ],
    requirements: REQUIREMENTS,
    dependencies: [
      {
        dependencyId: "dep-identity",
        title: "Enterprise identity service",
        description:
          "Availability of a stable customer identifier and authenticated service integration.",
        owner: "Identity Platform Owner",
        status: "Open",
        sourceReferences: [
          ref("src-architecture", "stable customer identifier"),
        ],
      },
    ],
    risks: [
      {
        riskId: "risk-retention",
        title: "Conflicting retention periods",
        description: "Two included sources specify five and seven years.",
        likelihood: "High",
        impact: "High",
        mitigation:
          "Data and control owners must approve one policy-backed period before release.",
        status: "Open",
        owner: "Data Owner",
      },
      {
        riskId: "risk-evidence",
        title: "Incomplete consent evidence",
        description:
          "Missing evidence fields could prevent reliable reconstruction.",
        likelihood: "Medium",
        impact: "High",
        mitigation: "Validate required evidence atomically at write time.",
        status: "Open",
        owner: "Tech Lead",
      },
      {
        riskId: "risk-access",
        title: "Unauthorized consent access",
        description: "Excessive access could expose sensitive consent history.",
        likelihood: "Medium",
        impact: "Critical",
        mitigation:
          "Use least privilege and attributable administrative access logs.",
        status: "Open",
        owner: "Security Owner",
      },
      {
        riskId: "risk-logging",
        title: "Sensitive data in logs",
        description:
          "Diagnostic logging could copy consent content or identifiers.",
        likelihood: "Medium",
        impact: "High",
        mitigation: "Allowlist safe log fields and test redaction.",
        status: "Open",
        owner: "Tech Lead",
      },
    ],
    openQuestions: [
      {
        openQuestionId: "oq-retention",
        question:
          "Is the approved retention period five or seven years, and which policy governs it?",
        owner: "Data Owner",
        dueDate: null,
        status: "Open",
        answer: null,
        affectedRequirementIds: ["REQ-DAT-002"],
      },
      {
        openQuestionId: "oq-channel",
        question: "Are assisted channels in scope for the first release?",
        owner: "Product Owner",
        dueDate: null,
        status: "Open",
        answer: null,
        affectedRequirementIds: ["REQ-FUN-003"],
      },
      {
        openQuestionId: "oq-performance",
        question: "What measurable response-time and throughput targets apply?",
        owner: "Solutions Architect",
        dueDate: null,
        status: "Open",
        answer: null,
        affectedRequirementIds: [],
      },
      {
        openQuestionId: "oq-notification",
        question: "Should consent withdrawal trigger a customer notification?",
        owner: "Product Owner",
        dueDate: null,
        status: "Open",
        answer: null,
        affectedRequirementIds: ["REQ-FUN-004"],
      },
    ],
    decisions: [
      {
        decisionId: "decision-event-history",
        title: "Append-only event history",
        decision:
          "Use an append-only model for consent state changes, subject to architecture approval.",
        rationale:
          "It preserves prior evidence while allowing a derived current state.",
        status: "Proposed",
        decidedBy: null,
        decidedAt: null,
        sourceReferences: [
          ref("src-privacy", "historical evidence required for audit"),
        ],
      },
    ],
    sourceAppendix: SOURCES.map((source) => source.documentId),
    changeLog: [],
    approval: null,
  };
}

const PRD = createPrd();

const baseProject: CanonicalProject = {
  schemaVersion: "1.0",
  intakeBlockers: [],
  intakeDraftOverride: null,
  metadata: {
    projectId: PROJECT_ID,
    name: "Digital Onboarding Consent Management",
    product: "Retail Digital Onboarding",
    businessDomain: "Retail banking onboarding",
    businessOwner: "Digital Sales Owner",
    productOwner: "Digital Onboarding Product Owner",
    targetAudience: [
      "Product owners",
      "Business analysts",
      "Architects",
      "Risk reviewers",
    ],
    targetRelease: "November 2026 pilot",
    outputLanguage: "English",
    prdTemplateId: activeTemplateId,
    technologyProfileId: "generic-banking-web-application-v1",
    jiraProjectKey: "DEMO",
    jiraHierarchyPreference: "Epic > Story > Subtask",
    riskClassification: "High",
    notes:
      "Use supplied domain terminology consistently. Open scope and lifecycle decisions require explicit owner confirmation.",
    scopeNotes: "",
    demoMode: true,
    createdAt: CREATED_AT,
    updatedAt: "2026-01-15T15:20:00.000Z",
  },
  sources: SOURCES,
  readiness: {
    analysisId: "readiness-demo-001",
    projectId: PROJECT_ID,
    confirmedInformation: [
      "One dossier_id is reused across the supported Alta Digital PyME channels.",
      "Document state changes retain checksum, channel, actor, timestamp, and correlation evidence.",
      "Verified eligible documents are reused before requesting another upload.",
      "Identity Hub MX and the Dossier API are the two named pilot integrations.",
    ],
    missingInformation: [
      "The exact trigger for the 30-day reusable-document window needs owner confirmation.",
    ],
    contradictions: [
      "The product brief leaves the reuse-window trigger open while the controls memo fixes post-decision deletion timing.",
    ],
    ambiguities: [
      "Branch-assisted handoff is desirable in one source and excluded from the pilot in another.",
    ],
    unsupportedAssumptions: [
      "Applicant expiry reminders are proposed but not source-backed.",
    ],
    missingStakeholders: [
      "The accountable owner for the reuse-window trigger has not been confirmed.",
    ],
    missingNonFunctionalAreas: [],
    clarificationQuestions: [
      {
        questionId: "cq-retention",
        projectId: PROJECT_ID,
        question:
          "When does the 30-day reusable-document window begin for the Alta Digital PyME pilot?",
        priority: "Critical",
        affectedSection: "Data requirements",
        affectedRequirementId: "REQ-DAT-002",
        targetRole: "Product Owner",
        purpose: "Source gap",
        stakeholderId: null,
        sourceReferences: [],
        rationale:
          "The source pack defines the reuse period but leaves its trigger for an accountable human decision.",
        status: "Open",
      },
      {
        questionId: "cq-performance",
        projectId: PROJECT_ID,
        question:
          "Which sourced response-time, availability, and load targets govern the Dossier API pilot?",
        priority: "High",
        affectedSection: "Business service and non-functional requirements",
        affectedRequirementId: null,
        targetRole: "Solutions Architect",
        purpose: "Source gap",
        stakeholderId: null,
        sourceReferences: [],
        rationale:
          "The architecture and controls source contains measurable pilot service targets that should be carried into the BRD.",
        status: "Deferred",
      },
      {
        questionId: "cq-channel",
        projectId: PROJECT_ID,
        question:
          "Is branch-assisted handoff included in the pilot alongside mobile and Web PyME?",
        priority: "High",
        affectedSection: "In-scope business capabilities",
        affectedRequirementId: "REQ-FUN-003",
        targetRole: "Product Owner",
        purpose: "Source gap",
        stakeholderId: null,
        sourceReferences: [],
        rationale:
          "Mobile and Web PyME are confirmed, while branch-assisted handoff is disputed across the sources.",
        status: "Deferred",
      },
    ],
    criticalBlockers: [],
    nonBlockingGaps: [
      "Success targets are not baselined.",
      "Notification behavior needs product confirmation.",
    ],
    recommendedSourceAdditions: [
      "Approved data-retention policy",
      "Performance service-level objectives",
    ],
    analyzedAt: "2026-01-15T15:10:00.000Z",
  },
  stakeholderInputs: [],
  draftFeedback: [],
  intakeConsistency: null,
  intakeArchives: [],
  clarificationQuestions: [],
  clarificationAnswers: [
    {
      answerId: "ca-performance-deferred",
      questionId: "cq-performance",
      disposition: "Deferred",
      response: "Continue with a visible gap; do not invent a target.",
      answeredBy: "Product Owner (demo)",
      answeredAt: "2026-01-15T15:12:00.000Z",
    },
    {
      answerId: "ca-channel-deferred",
      questionId: "cq-channel",
      disposition: "Deferred",
      response:
        "Treat web and mobile as confirmed; assisted channels remain unresolved.",
      answeredBy: "Product Owner (demo)",
      answeredAt: "2026-01-15T15:13:00.000Z",
    },
  ],
  prd: PRD,
  prdVersions: [
    {
      versionId: "prd-version-0.1",
      projectId: PROJECT_ID,
      version: "0.1",
      timestamp: "2026-01-15T15:20:00.000Z",
      actor: "MockModelProvider",
      changeReason: "Initial deterministic demo generation",
      promptVersion: downstreamDeliveryEnabled
        ? "prd-authoring-v1"
        : "brd-authoring-v3",
      model: "mock-specbuilder-v1",
      relatedRunId: RUN_ID,
      previousVersionId: null,
      snapshot: PRD,
    },
  ],
  reviewFindings: [
    {
      findingId: "finding-retention-conflict",
      severity: "High",
      category: "Contradiction",
      affectedSection: "Data requirements",
      affectedRequirementIds: ["REQ-DAT-002"],
      explanation:
        "The pilot sources leave the reusable-document expiry trigger and temporary-copy deletion boundary for accountable-owner confirmation.",
      evidence: [
        "Product brief: confirm when the 30-day reuse window begins",
        "Controls memo: delete temporary working copies after a final decision",
      ],
      proposedRemediation:
        "Confirm the documented pilot lifecycle position and retain it in the decision log for final owner sign-off.",
      humanJudgmentRequired: true,
      source: "Model review",
      status: "Open",
    },
    {
      findingId: "finding-missing-performance",
      severity: "High",
      category: "Missing NFR",
      affectedSection: "Business service and non-functional requirements",
      affectedRequirementIds: [],
      explanation:
        "The BRD needs the pilot response-time and availability measures tied to the Dossier API.",
      evidence: ["The Quality Guide requires measurable service targets."],
      proposedRemediation:
        "Have the architecture and product owners provide measurable targets.",
      humanJudgmentRequired: true,
      source: "Model review",
      status: "Open",
    },
    {
      findingId: "finding-weak-ac",
      severity: "Medium",
      category: "Acceptance-criteria quality",
      affectedSection: "Business and functional requirements",
      affectedRequirementIds: ["REQ-FUN-003"],
      explanation:
        "The dossier is available does not specify the resume channel, reused state, or observable outcome.",
      evidence: ["AC-FUN-003-01: The dossier is available."],
      proposedRemediation:
        "Add mobile and Web PyME preconditions, the returned dossier state, and the duplicate-upload outcome.",
      humanJudgmentRequired: false,
      source: "Model review",
      status: "Open",
    },
    {
      findingId: "finding-unsupported-notification",
      severity: "Low",
      category: "Unsupported inference",
      affectedSection: "Business and functional requirements",
      affectedRequirementIds: ["REQ-FUN-004"],
      explanation:
        "No included source requires an applicant reminder before reusable-document expiry.",
      evidence: [
        "The requirement has no source references and is marked inferred.",
      ],
      proposedRemediation:
        "Confirm or reject the proposal during human review.",
      humanJudgmentRequired: true,
      source: "Deterministic",
      status: "Open",
    },
  ],
  qualityReport: {
    sectionScores: [],
    reportId: "quality-demo-001",
    projectId: PROJECT_ID,
    generatedAt: "2026-01-15T15:25:00.000Z",
    metrics: [
      {
        metricId: "required-section-completion",
        label: "Required-section completion",
        numerator: 24,
        denominator: 24,
        calculation:
          "24 completed or drafted required sections / 24 required sections",
        status: "Good",
        relatedFindingIds: [],
      },
      {
        metricId: "requirement-traceability",
        label: "Requirement traceability",
        numerator: 8,
        denominator: 9,
        calculation: "8 source-backed requirements / 9 total requirements",
        status: "Attention",
        relatedFindingIds: ["finding-unsupported-notification"],
      },
      {
        metricId: "acceptance-criteria-coverage",
        label: "Acceptance-criteria coverage",
        numerator: 4,
        denominator: 4,
        calculation:
          "4 functional requirements with criteria / 4 functional requirements",
        status: "Good",
        relatedFindingIds: ["finding-weak-ac"],
      },
      {
        metricId: "critical-findings",
        label: "Critical findings resolved",
        numerator: 0,
        denominator: 0,
        calculation: "No Critical findings are open",
        status: "Good",
        relatedFindingIds: [],
      },
      {
        metricId: "jira-readiness",
        label: "Jira readiness",
        numerator: 7,
        denominator: 9,
        calculation:
          "7 requirements are decomposable without an unresolved owner decision / 9 total",
        status: "Attention",
        relatedFindingIds: [
          "finding-retention-conflict",
          "finding-missing-performance",
        ],
      },
    ],
    compositePercent: 78,
    approvalAllowed: true,
    jiraReady: false,
  },
  jiraWorkItems: [
    {
      externalId: "EPIC-001",
      workType: "Epic",
      parentExternalId: null,
      summary: "Consent capture and lifecycle",
      description:
        "Capture, display, and change customer consent through the confirmed onboarding channels.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required", "consent-management"],
      component: "Onboarding",
      sourceRequirementIds: [
        "REQ-FUN-001",
        "REQ-FUN-002",
        "REQ-FUN-003",
        "REQ-FUN-004",
      ],
      acceptanceCriteria: [],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: ["Assisted-channel coverage remains unresolved."],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-001",
      workType: "Story",
      parentExternalId: "EPIC-001",
      summary: "Capture an explicit onboarding consent choice",
      description: "Implement REQ-FUN-001 from the canonical PRD.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required"],
      component: "Onboarding",
      sourceRequirementIds: ["REQ-FUN-001"],
      acceptanceCriteria: [
        REQUIREMENTS[0]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: [],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-002",
      workType: "Story",
      parentExternalId: "EPIC-001",
      summary: "Withdraw active consent",
      description:
        "Implement REQ-FUN-002 while preserving historical evidence.",
      priority: "High",
      labels: ["ai-generated", "human-review-required"],
      component: "Onboarding",
      sourceRequirementIds: ["REQ-FUN-002"],
      acceptanceCriteria: [
        REQUIREMENTS[2]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: [],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-003",
      workType: "Story",
      parentExternalId: "EPIC-001",
      summary: "Apply consent capture to confirmed channels",
      description:
        "Implement REQ-FUN-003 for web and mobile; do not infer assisted-channel scope.",
      priority: "High",
      labels: ["ai-generated", "human-review-required"],
      component: "Channels",
      sourceRequirementIds: ["REQ-FUN-003"],
      acceptanceCriteria: [
        REQUIREMENTS[7]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: ["Are assisted channels in scope?"],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "EPIC-002",
      workType: "Epic",
      parentExternalId: null,
      summary: "Consent evidence and platform controls",
      description:
        "Create auditable evidence, identity linkage, access control, and safe operations.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required", "consent-management"],
      component: "Consent Service",
      sourceRequirementIds: [
        "REQ-DAT-001",
        "REQ-DAT-002",
        "REQ-INT-001",
        "REQ-OBS-001",
        "REQ-SEC-001",
      ],
      acceptanceCriteria: [],
      dependencies: ["dep-identity"],
      nonFunctionalRequirements: ["Performance targets remain missing."],
      openQuestions: ["Which retention period is approved?"],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-004",
      workType: "Story",
      parentExternalId: "EPIC-002",
      summary: "Record complete consent evidence",
      description:
        "Implement REQ-DAT-001 and link events to a stable identity.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required"],
      component: "Consent Service",
      sourceRequirementIds: ["REQ-DAT-001", "REQ-INT-001"],
      acceptanceCriteria: [
        REQUIREMENTS[1]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: ["dep-identity"],
      nonFunctionalRequirements: [],
      openQuestions: [],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-005",
      workType: "Story",
      parentExternalId: "EPIC-002",
      summary: "Preserve immutable consent history",
      description:
        "Implement REQ-DAT-002 after a human resolves the retention conflict.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required", "blocked-by-decision"],
      component: "Consent Service",
      sourceRequirementIds: ["REQ-DAT-002"],
      acceptanceCriteria: [
        REQUIREMENTS[3]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: ["Is the approved retention period five or seven years?"],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-006",
      workType: "Story",
      parentExternalId: "EPIC-002",
      summary: "Enforce least-privilege access to consent records",
      description: "Implement REQ-SEC-001 with attributable access decisions.",
      priority: "Critical",
      labels: ["ai-generated", "human-review-required"],
      component: "Security",
      sourceRequirementIds: ["REQ-SEC-001"],
      acceptanceCriteria: [
        REQUIREMENTS[6]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: [],
      openQuestions: [],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
    {
      externalId: "STORY-007",
      workType: "Story",
      parentExternalId: "EPIC-002",
      summary: "Emit safe consent-service telemetry",
      description:
        "Implement REQ-OBS-001 without logging consent text or secrets.",
      priority: "High",
      labels: ["ai-generated", "human-review-required"],
      component: "Operations",
      sourceRequirementIds: ["REQ-OBS-001"],
      acceptanceCriteria: [
        REQUIREMENTS[5]?.acceptanceCriteria[0]?.statement ?? "",
      ],
      dependencies: [],
      nonFunctionalRequirements: ["Performance targets remain missing."],
      openQuestions: [],
      reviewStatus: "Draft",
      humanApprovalStatus: "Not approved",
      publicationStatus: "Not published",
    },
  ],
  approvals: [],
  workflowRuns: [
    {
      runId: RUN_ID,
      projectId: PROJECT_ID,
      state: "SOURCES_INGESTED",
      startedAt: CREATED_AT,
      completedAt: null,
      revisionCount: 0,
      blockedReason: null,
      transitions: [
        {
          transitionId: "transition-demo-001",
          previousState: "DRAFT_INTAKE",
          newState: "SOURCES_INGESTED",
          timestamp: "2026-01-15T15:05:00.000Z",
          actorType: "Human",
          actorId: "demo-business-analyst",
          reason: `Included ${DEMO_SOURCE_PACK.length} sources in the project intake.`,
          relatedArtifactVersion: null,
          modelCallId: null,
        },
      ],
    },
  ],
  promptVersions: [
    [
      "readiness",
      "clarification-suggestion-v2",
      "prompts/clarification-suggestion-v2.md",
      "bfb7f41bac546212af71fd927b12e83e4949392f94f5b1b50e25d1e8dba9daac",
    ],
    [
      "readiness",
      "intake-consistency-v1",
      "prompts/intake-consistency-v1.md",
      "64bb128d0ad3ac29f2310f3f8ef0b80d7ca6c57756fca9d1607a65b506a0634d",
    ],
    [
      "readiness",
      "readiness-v4",
      "prompts/readiness-v4.md",
      "69cbdb20fc8287337650c607a0c2320deaff6d8e84996351b5fa2be1543fe8df",
    ],
    downstreamDeliveryEnabled
      ? [
          "authoring",
          "prd-authoring-v1",
          "prompts/prd-authoring-v1.md",
          "c9d25a3c6d9540475d71e7ddbef98a0aefc0d5b7f6898845cbcb48517dbd7b7d",
        ]
      : [
          "authoring",
          "brd-authoring-v3",
          "prompts/brd-authoring-v3.md",
          "fda320f9f871c58f67a23825c8b277c2110c58b5ec995084384f0fb26ec5d048",
        ],
    downstreamDeliveryEnabled
      ? [
          "review",
          "independent-review-v1",
          "prompts/independent-review-v1.md",
          "956e8f34e3e1da6161e427a4162534ef42912a86d4e9743a09f312acc53ec53b",
        ]
      : [
          "review",
          "brd-independent-review-v3",
          "prompts/brd-independent-review-v3.md",
          "299f3a3808473c76b241dccfd737404039ac22449567bd5c740a8f6e33bd6d1c",
        ],
    downstreamDeliveryEnabled
      ? [
          "revision",
          "targeted-revision-v1",
          "prompts/targeted-revision-v1.md",
          "9724c7d30152351f3774b6efb10401fa470ad42c7eeb5efd172799bc3e1e6da6",
        ]
      : [
          "revision",
          "brd-targeted-revision-v1",
          "prompts/brd-targeted-revision-v1.md",
          "453a32c0b829319c8db0fa114f8976350429cb5b776ad191eda072e2d1c66ecf",
        ],
    ...(downstreamDeliveryEnabled
      ? [
          [
            "jira",
            "jira-backlog-v1",
            "prompts/jira-backlog-v1.md",
            "3c049eb8c8eb819c24325eed1a473904439775d419069c3a33bf7766152dcd61",
          ],
        ]
      : []),
  ].map(([workflowStep, version, path, checksum]) => ({
    promptId: `prompt-${version}`,
    workflowStep: workflowStep ?? "unknown",
    version: version ?? "unknown-v1",
    path: path ?? "prompts/unknown.md",
    checksum: checksum ?? "f".repeat(64),
    active: true,
  })),
  modelUsage: [
    {
      usageId: "usage-readiness-001",
      callId: "call-readiness-001",
      projectId: PROJECT_ID,
      runId: RUN_ID,
      workflowStep: "readiness",
      model: "mock-specbuilder-v1",
      promptVersion: "readiness-v1",
      startedAt: "2026-01-15T15:09:58.800Z",
      latencyMs: 1200,
      inputTokens: 2240,
      cachedInputTokens: 0,
      outputTokens: 620,
      reasoningTokens: 0,
      totalTokens: 2860,
      retryCount: 0,
      outcome: "Success",
      simulated: true,
      estimatedCost: 0,
      currency: "USD",
    },
    {
      usageId: "usage-authoring-001",
      callId: "call-authoring-001",
      projectId: PROJECT_ID,
      runId: RUN_ID,
      workflowStep: "authoring",
      model: "mock-specbuilder-v1",
      promptVersion: downstreamDeliveryEnabled
        ? "prd-authoring-v1"
        : "brd-authoring-v3",
      startedAt: "2026-01-15T15:19:57.200Z",
      latencyMs: 2800,
      inputTokens: 4860,
      cachedInputTokens: 0,
      outputTokens: 3120,
      reasoningTokens: 0,
      totalTokens: 7980,
      retryCount: 0,
      outcome: "Success",
      simulated: true,
      estimatedCost: 0,
      currency: "USD",
    },
  ],
  auditEvents: [
    {
      eventId: "audit-demo-001",
      projectId: PROJECT_ID,
      runId: RUN_ID,
      previousState: "DRAFT_INTAKE",
      newState: "SOURCES_INGESTED",
      timestamp: "2026-01-15T15:05:00.000Z",
      actorType: "Human",
      actorId: "demo-business-analyst",
      reason: `Included ${DEMO_SOURCE_PACK.length} sources in the project intake.`,
      relatedArtifactVersion: null,
      modelCallId: null,
      correlationId: "corr-demo-001",
      metadata: { sourceCount: 8 },
    },
  ],
};

Object.assign(baseProject.metadata, {
  name: "Alta Digital PyME: Expediente Único",
  product: "Alta Digital PyME",
  businessDomain:
    "Cross-channel onboarding for small-business checking accounts in Mexico",
  businessOwner: "Francisco Mendoza, Business Sponsor",
  productOwner: "Laura Ortega, Product Owner",
  targetRelease: "Pilot - November 2026",
  notes:
    "The confirmed pilot channels are the mobile app for sole proprietors and Web PyME for legal representatives. Branch-assisted handoff and the dossier lifecycle require explicit human decisions.\n\nNamed requirements reviewer: Mariana Lopez, Domain SME\n\nDomain Quality Guide: Alta Digital PyME BRD Quality Guide v1\n\nDomain Quality Guide threshold: 75\n\nIn-scope integration 1: Identity Hub MX | Party identity lookup | Owner: Identity Platform | Read-only API | Test tenant required.\n\nIn-scope integration 2: Dossier API | Cross-channel application state | Owner: Alta Digital Platform | Read/write REST API | Sandbox required.",
});

baseProject.auditEvents = [
  {
    eventId: "audit-demo-source-pack",
    projectId: PROJECT_ID,
    runId: RUN_ID,
    previousState: "DRAFT_INTAKE",
    newState: "SOURCES_INGESTED",
    timestamp: "2026-01-15T15:05:00.000Z",
    actorType: "Human",
    actorId: "francisco-mendoza-demo",
    reason:
      "Included three Alta Digital PyME source documents in the project intake.",
    relatedArtifactVersion: null,
    modelCallId: null,
    correlationId: "corr-demo-source-pack",
    metadata: { sourceCount: DEMO_SOURCE_PACK.length },
  },
];

baseProject.clarificationQuestions =
  baseProject.readiness?.clarificationQuestions ?? [];

export const DEMO_PROJECT: CanonicalProject =
  CanonicalProjectSchema.parse(baseProject);

export function createDemoProject(): CanonicalProject {
  return structuredClone(DEMO_PROJECT);
}

export function createDemoStarterProject(): CanonicalProject {
  const project = createDemoProject();
  project.readiness = null;
  project.clarificationQuestions = [];
  project.clarificationAnswers = [];
  project.prd = null;
  project.prdVersions = [];
  project.reviewFindings = [];
  project.qualityReport = null;
  project.jiraWorkItems = [];
  project.approvals = [];
  project.modelUsage = [];
  project.workflowRuns = [
    {
      runId: RUN_ID,
      projectId: PROJECT_ID,
      state: "SOURCES_INGESTED",
      startedAt: CREATED_AT,
      completedAt: null,
      revisionCount: 0,
      blockedReason: null,
      transitions: [
        {
          transitionId: "transition-demo-source-pack",
          previousState: "DRAFT_INTAKE",
          newState: "SOURCES_INGESTED",
          timestamp: "2026-01-15T15:05:00.000Z",
          actorType: "Human",
          actorId: "francisco-mendoza-demo",
          reason: "Loaded the Alta Digital PyME source pack.",
          relatedArtifactVersion: null,
          modelCallId: null,
        },
      ],
    },
  ];
  project.auditEvents = structuredClone(baseProject.auditEvents);
  return CanonicalProjectSchema.parse(project);
}
