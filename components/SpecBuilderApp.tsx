"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { ClarificationComposer } from "@/components/ClarificationComposer";
import { IntakeBlockerReview } from "@/components/IntakeBlockerReview";
import { RequirementDraftEditor } from "@/components/RequirementDraftEditor";
import { StartVersionDialog } from "@/components/StartVersionDialog";
import { DraftFeedbackForm } from "@/components/DraftFeedbackForm";
import { StakeholderChecklist } from "@/components/StakeholderChecklist";
import { VersionChanges, VersionHistory } from "@/components/VersionHistory";
import { VoiceInput } from "@/components/VoiceInput";
import {
  activeTemplateId,
  artifactLabel,
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
  visibleSectionTitle,
} from "@/lib/product-scope";
import {
  DraftFeedbackSchema,
  IntakeArchiveSchema,
  IntakeBlockerSchema,
  IntakeDraftOverrideSchema,
  ExportApprovalDecisionSchema,
  PRDVersionSchema,
  QualityReportSchema,
  StakeholderInputSchema,
  SourceReferenceSchema,
  SourceDocumentSchema,
  type CanonicalProject,
} from "@/lib/schemas";
import { comparePrdVersions } from "@/lib/validation/version-changes";

type View =
  | "dashboard"
  | "project-setup"
  | "sources"
  | "readiness"
  | "prd-workspace"
  | "quality-review"
  | "jira-backlog"
  | "exports"
  | "run-history"
  | "settings";

type ActionName =
  | "RUN_READINESS"
  | "ANSWER_CLARIFICATION"
  | "GENERATE_PRD"
  | "RUN_REVIEW"
  | "APPLY_REVISION"
  | "SAVE_PRD"
  | "APPROVE_PRD"
  | "GENERATE_JIRA"
  | "JIRA_DRY_RUN"
  | "OVERRIDE_BLOCKER"
  | "RESOLVE_INTAKE_BLOCKER"
  | "RESET_DEMO"
  | "START_NEW_VERSION";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "teal";

interface SourceItem {
  id: string;
  name: string;
  kind: string;
  authority: string;
  chunks: number;
  contentBlocks: Array<{
    id: string;
    heading: string;
    pageNumber: number | null;
    text: string;
  }>;
  status: "Included" | "Excluded" | "Needs review";
  preview: string;
  createdAt?: string;
  flagged?: boolean;
}

interface RequirementItem {
  id: string;
  title: string;
  category: string;
  priority: string;
  status: "Source-backed" | "Human-approved" | "Inferred" | "Conflicting";
  description: string;
  criteria: string[];
  citations: string[];
}

interface PrdSectionItem {
  id: string;
  title: string;
  order: number;
  status: "Empty" | "Draft" | "Complete" | "Approved";
  requirementLevel: "Required" | "Recommended" | "Optional";
  content: string;
  requirementIds: string[];
}

interface QualityMetric {
  label: string;
  numerator: number;
  denominator: number;
  calculation: string;
  status: "Pass" | "Attention" | "Blocked";
}

interface FindingItem {
  id: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  title: string;
  description: string;
  status: "Open" | "Accepted" | "Resolved" | "Rejected" | "Overridden";
  requirement?: string;
  requirementIds?: string[];
  affectedSection?: string;
  remediation?: string;
  evidence?: string[];
  humanJudgmentRequired?: boolean;
}

interface JiraItem {
  id: string;
  type: "Epic" | "Story" | "Task" | "Subtask";
  parent?: string;
  summary: string;
  priority: string;
  requirementIds: string[];
  labels: string[];
  criteria: string[];
  approvalStatus?: string;
  reviewStatus?: string;
  publicationStatus?: string;
}

interface RunItem {
  id: string;
  step?: string;
  operation: string;
  timestamp: string;
  model: string;
  duration: string;
  tokens: string;
  cost: string;
  status: "Completed" | "Needs review";
}

interface ClarificationItem {
  id: string;
  severity: "Blocking" | "Required" | "Recommended";
  title: string;
  detail: string;
  owner: string;
  status: "Open" | "Answered" | "Deferred" | "Not applicable";
  purpose?: CanonicalProject["clarificationQuestions"][number]["purpose"];
  stakeholderId?: string | null;
  sourceReferences?: CanonicalProject["clarificationQuestions"][number]["sourceReferences"];
}

interface ClarificationAnswerItem {
  id: string;
  questionId: string;
  response: string;
  answeredBy: string;
  disposition: string;
}

interface DemoProject {
  id: string;
  name: string;
  product: string;
  owner: string;
  reviewer: string;
  qualityThreshold: number;
  version: string;
  hasPrd: boolean;
  hasQualityReport: boolean;
  prdTitle: string;
  prdSections: PrdSectionItem[];
  state: string;
  mode: "Demo mode" | "Live-model mode";
  approval: "Draft" | "Approved";
  sources: SourceItem[];
  sourceDocuments: CanonicalProject["sources"];
  questions: ClarificationItem[];
  answers: ClarificationAnswerItem[];
  criticalBlockers: string[];
  intakeBlockers: CanonicalProject["intakeBlockers"];
  intakeDraftOverride: CanonicalProject["intakeDraftOverride"];
  readinessFacts: {
    analyzedAt?: string;
    confirmedCount: number;
    missingCount: number;
    contradictionCount: number;
    gapCount: number;
    missingNfrCount: number;
  };
  requirements: RequirementItem[];
  qualityScore: number;
  quality: QualityMetric[];
  findings: FindingItem[];
  jira: JiraItem[];
  runs: RunItem[];
  stakeholderInputs: CanonicalProject["stakeholderInputs"];
  draftFeedback: CanonicalProject["draftFeedback"];
  prdVersions: CanonicalProject["prdVersions"];
  sectionScores: NonNullable<
    CanonicalProject["qualityReport"]
  >["sectionScores"];
  readinessContradictions: string[];
  currentExportApproval: ReturnType<typeof ExportApprovalDecisionSchema.parse>;
  intakeArchives: CanonicalProject["intakeArchives"];
  scopeNotes: string;
  outputLanguage: CanonicalProject["metadata"]["outputLanguage"];
}

interface ApiEnvelope {
  data?: unknown;
  correlationId?: string;
  error?: { code?: string; message?: string; details?: unknown };
}

type CanonicalProjectView = Pick<
  CanonicalProject,
  | "metadata"
  | "sources"
  | "clarificationQuestions"
  | "clarificationAnswers"
  | "readiness"
  | "prd"
  | "qualityReport"
  | "reviewFindings"
  | "jiraWorkItems"
  | "workflowRuns"
  | "modelUsage"
>;

const fallbackClarifications: ClarificationItem[] = [
  {
    id: "CLR-001",
    severity: "Blocking",
    title: "When does the application dossier expire?",
    detail:
      "The product brief allows reuse for 30 days, while the operations plan requires manual review after 24 hours.",
    owner: "Product Owner",
    status: "Open",
  },
  {
    id: "CLR-002",
    severity: "Required",
    title: "Which document exceptions require an operations case?",
    detail:
      "The source pack names unreadable, expired, and mismatched documents but does not assign every exception to an operations queue.",
    owner: "Risk or Control Reviewer",
    status: "Deferred",
  },
  {
    id: "CLR-003",
    severity: "Recommended",
    title: "What service targets apply during the pilot?",
    detail:
      "Availability, dossier retrieval time, recovery, and manual-case response targets need named owners.",
    owner: "Architect",
    status: "Deferred",
  },
];

const navigation: Array<{
  id: View;
  label: string;
  icon: Parameters<typeof Icon>[0]["name"];
  section?: string;
}> = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  {
    id: "project-setup",
    label: "Project setup",
    icon: "folder",
    section: "BUILD",
  },
  { id: "sources", label: "Sources", icon: "file" },
  { id: "readiness", label: "Readiness", icon: "activity" },
  {
    id: "prd-workspace",
    label: `${artifactLabel} workspace`,
    icon: "clipboard",
    section: "REVIEW",
  },
  { id: "quality-review", label: "Quality review", icon: "shield" },
  ...(downstreamDeliveryEnabled
    ? ([{ id: "jira-backlog", label: "Jira backlog", icon: "jira" }] as const)
    : []),
  { id: "exports", label: "Exports", icon: "download", section: "DELIVER" },
  { id: "run-history", label: "Run history & metrics", icon: "history" },
  { id: "settings", label: "Settings", icon: "settings", section: "SYSTEM" },
];

const demoProject: DemoProject = {
  id: "demo",
  name: "Alta Digital PyME: Expediente Único",
  product: "Expediente Único",
  owner: "Laura Ortega, Product Owner",
  reviewer: "Mariana Lopez, Domain SME",
  qualityThreshold: 75,
  stakeholderInputs: [],
  draftFeedback: [],
  prdVersions: [],
  sectionScores: [],
  readinessContradictions: [],
  intakeArchives: [],
  scopeNotes: "",
  outputLanguage: "English",
  currentExportApproval: {
    allowed: false,
    reason: "Approve the current document version before downloading exports.",
  },
  version: "0.3",
  hasPrd: true,
  hasQualityReport: true,
  prdTitle: `${artifactLabel} | Alta Digital PyME: Expediente Único`,
  prdSections: [
    {
      id: "executive-summary",
      title: "Executive summary",
      order: 0,
      status: "Complete",
      requirementLevel: "Required",
      content:
        "Alta Digital PyME creates one reusable application dossier across mobile, web, and assisted onboarding while keeping document decisions and manual exceptions auditable.",
      requirementIds: [],
    },
    {
      id: "requirements-catalogue",
      title: "Requirements catalogue",
      order: 1,
      status: "Draft",
      requirementLevel: "Required",
      content:
        "The initial scope covers cross-channel dossier retrieval, verified-document reuse, human exception routing, and measurable service targets.",
      requirementIds: [
        "REQ-ALTA-001",
        "REQ-ALTA-002",
        "REQ-ALTA-003",
        "REQ-ALTA-004",
      ],
    },
  ],
  state: "HUMAN_REVIEW",
  mode: "Demo mode",
  approval: "Draft",
  questions: fallbackClarifications,
  answers: [],
  criticalBlockers: [],
  intakeBlockers: [],
  intakeDraftOverride: null,
  sourceDocuments: [],
  readinessFacts: {
    confirmedCount: 0,
    missingCount: 0,
    contradictionCount: 0,
    gapCount: 0,
    missingNfrCount: 0,
  },
  sources: [
    {
      id: "SRC-001",
      name: "alta-digital-pyme-product-brief.docx",
      kind: "Business input",
      authority: "Authoritative",
      chunks: 11,
      contentBlocks: [],
      status: "Included",
      preview:
        "A customer or legal representative can resume the same PyME onboarding dossier across supported channels for up to 30 days.",
    },
    {
      id: "SRC-002",
      name: "alta-digital-pyme-architecture-controls-memo.docx",
      kind: "Architecture and controls",
      authority: "Authoritative",
      chunks: 14,
      contentBlocks: [],
      status: "Included",
      preview:
        "Verified documents can be reused only when integrity, ownership, validity, and source checks still pass.",
    },
    {
      id: "SRC-003",
      name: "alta-digital-pyme-pilot-operations-plan.docx",
      kind: "Operations plan",
      authority: "Supporting",
      chunks: 10,
      contentBlocks: [],
      status: "Needs review",
      preview:
        "Applications inactive for 24 hours enter an operations review queue before digital processing resumes.",
      flagged: true,
    },
  ],
  requirements: [
    {
      id: "REQ-ALTA-001",
      title: "Retrieve one dossier across channels",
      category: "Functional",
      priority: "Must",
      status: "Source-backed",
      description:
        "The platform shall retrieve the same active PyME onboarding dossier from mobile, web, and assisted channels after identity verification.",
      criteria: [
        "A verified representative sees the latest saved application state in every supported channel.",
        "Concurrent updates are versioned and do not overwrite a newer dossier state.",
      ],
      citations: ["SRC-001 · chunk 3", "SRC-002 · chunk 5"],
    },
    {
      id: "REQ-ALTA-002",
      title: "Reuse verified documents",
      category: "Functional",
      priority: "Must",
      status: "Conflicting",
      description:
        "The platform shall reuse a previously verified document only while its integrity, ownership, validity, and source checks remain valid.",
      criteria: [
        "A reused document retains its verification result, source, timestamp, and checksum.",
        "The product owner resolves whether the 30-day dossier window or 24-hour operations threshold controls reuse.",
      ],
      citations: [
        "SRC-001 · chunk 6",
        "SRC-002 · chunk 8",
        "SRC-003 · chunk 4",
      ],
    },
    {
      id: "REQ-ALTA-003",
      title: "Route document exceptions to operations",
      category: "Functional",
      priority: "Must",
      status: "Source-backed",
      description:
        "The platform shall create an operations case when a document cannot be accepted automatically.",
      criteria: [
        "The case includes the dossier, failed check, supporting evidence, priority, and accountable queue.",
        "The digital journey shows a clear pending-review status without exposing internal control details.",
      ],
      citations: ["SRC-002 · chunk 10", "SRC-003 · chunk 7"],
    },
    {
      id: "REQ-ALTA-004",
      title: "Meet pilot service targets",
      category: "Non-functional",
      priority: "Should",
      status: "Inferred",
      description:
        "The dossier service should meet agreed availability, retrieval-time, recovery, and manual-case response targets during the pilot.",
      criteria: [
        "Each target has a value, measurement window, monitoring source, and accountable owner before pilot approval.",
      ],
      citations: ["SRC-002 · chunk 12", "SRC-003 · chunk 9"],
    },
  ],
  qualityScore: 84,
  quality: [
    {
      label: "Required-section completion",
      numerator: 12,
      denominator: 12,
      calculation: "Completed required sections ÷ required sections",
      status: "Pass",
    },
    {
      label: "Requirement traceability",
      numerator: 9,
      denominator: 10,
      calculation: "Requirements with valid citations ÷ total requirements",
      status: "Attention",
    },
    {
      label: "Acceptance-criteria coverage",
      numerator: 18,
      denominator: 20,
      calculation: "Testable criteria ÷ total criteria",
      status: "Attention",
    },
    {
      label: "Requirement testability",
      numerator: 8,
      denominator: 10,
      calculation: "Requirements passing testability checks ÷ total",
      status: "Attention",
    },
    {
      label: "NFR category coverage",
      numerator: 4,
      denominator: 6,
      calculation: "Covered required NFR categories ÷ expected categories",
      status: "Attention",
    },
    {
      label: "Bank-specific language",
      numerator: 9,
      denominator: 10,
      calculation:
        "Requirements grounded in identified sources ÷ total requirements",
      status: "Attention",
    },
  ],
  findings: [
    {
      id: "FND-001",
      severity: "Critical",
      title: "Dossier lifecycle rules conflict",
      description:
        "The product brief permits a 30-day reusable dossier, while the pilot plan sends applications to manual review after 24 hours.",
      status: "Open",
      requirement: "REQ-ALTA-002",
      humanJudgmentRequired: true,
    },
    {
      id: "FND-002",
      severity: "High",
      title: "Pilot service targets need values",
      description:
        "Availability, dossier retrieval, recovery, and manual-case response targets do not yet have approved values and owners.",
      status: "Open",
      requirement: "REQ-ALTA-004",
      humanJudgmentRequired: false,
    },
    {
      id: "FND-003",
      severity: "Medium",
      title: "Exception ownership is incomplete",
      description:
        "The source pack does not assign every document failure type to an accountable operations queue.",
      status: "Open",
      requirement: "REQ-ALTA-003",
      humanJudgmentRequired: true,
    },
  ],
  jira: [
    {
      id: "EPIC-ALTA-01",
      type: "Epic",
      summary: "Cross-channel dossier continuity",
      priority: "Highest",
      requirementIds: ["REQ-ALTA-001", "REQ-ALTA-002"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [],
    },
    {
      id: "STORY-ALTA-01",
      type: "Story",
      parent: "EPIC-ALTA-01",
      summary: "Resume a PyME application in another channel",
      priority: "Highest",
      requirementIds: ["REQ-ALTA-001"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [
        "Retrieve the latest dossier after identity verification",
        "Preserve every saved field and document reference",
      ],
    },
    {
      id: "STORY-ALTA-02",
      type: "Story",
      parent: "EPIC-ALTA-01",
      summary: "Reuse a document with valid verification evidence",
      priority: "High",
      requirementIds: ["REQ-ALTA-002"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [
        "Recheck document validity before reuse",
        "Retain the verification source, timestamp, and checksum",
      ],
    },
    {
      id: "STORY-ALTA-03",
      type: "Story",
      parent: "EPIC-ALTA-01",
      summary: "Protect concurrent dossier updates",
      priority: "High",
      requirementIds: ["REQ-ALTA-001"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [
        "Reject an update based on an outdated dossier version",
        "Show the user how to reload the latest saved state",
      ],
    },
    {
      id: "EPIC-ALTA-02",
      type: "Epic",
      summary: "Document exceptions and pilot operations",
      priority: "High",
      requirementIds: ["REQ-ALTA-003", "REQ-ALTA-004"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [],
    },
    {
      id: "STORY-ALTA-04",
      type: "Story",
      parent: "EPIC-ALTA-02",
      summary: "Create an operations case for a document exception",
      priority: "Highest",
      requirementIds: ["REQ-ALTA-003"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [
        "Include the failed check and supporting evidence",
        "Route the case to the accountable operations queue",
      ],
    },
    {
      id: "STORY-ALTA-05",
      type: "Story",
      parent: "EPIC-ALTA-02",
      summary: "Show the applicant a pending-review status",
      priority: "High",
      requirementIds: ["REQ-ALTA-003"],
      labels: ["alta-digital", "human-review-required"],
      criteria: ["Explain the next step without exposing internal controls"],
    },
    {
      id: "STORY-ALTA-06",
      type: "Story",
      parent: "EPIC-ALTA-02",
      summary: "Monitor pilot service targets",
      priority: "Medium",
      requirementIds: ["REQ-ALTA-004"],
      labels: ["alta-digital", "human-review-required"],
      criteria: [
        "Report each approved target from a named monitoring source",
        "Alert the accountable owner when a target is missed",
      ],
    },
  ],
  runs: [],
};

const personas = [
  "Business Analyst",
  "Product Owner",
  "Architect",
  "Risk or Control Reviewer",
  "Administrator",
];

const modelStepLabels: Record<string, string> = {
  readiness: "Source review and questions",
  authoring: `${artifactLabel} drafting`,
  review: "Requirements check",
  revision: "Suggested fixes",
  jira: "Epics and stories",
};

const demoSourcePackFiles = [
  "alta-digital-pyme-product-brief.docx",
  "alta-digital-pyme-architecture-controls-memo.docx",
  "alta-digital-pyme-pilot-operations-plan.docx",
  "alta-digital-pyme-reference-brd.md",
  "alta-digital-pyme-quality-guide.md",
  "alta-digital-pyme-domain-glossary.md",
  "alta-digital-pyme-control-references.md",
  "alta-digital-pyme-expediente-service.py",
] as const;

const demoSourcePackDownloads = [
  {
    filename: demoSourcePackFiles[0],
    label: "Product brief",
    description: "Scope, personas, journeys, outcomes, data, and decisions",
  },
  {
    filename: demoSourcePackFiles[1],
    label: "Systems & controls",
    description: "Systems touched, service targets, controls, and recovery",
  },
  {
    filename: demoSourcePackFiles[2],
    label: "Pilot operations plan",
    description: "Scenarios, operating model, go-live, and rollback",
  },
  {
    filename: demoSourcePackFiles[3],
    label: "Reference BRD",
    description:
      "Approved structure, requirement pattern, and acceptance style",
  },
  {
    filename: demoSourcePackFiles[4],
    label: "Domain Quality Guide",
    description: "Pilot score threshold and mandatory review checks",
  },
  {
    filename: demoSourcePackFiles[5],
    label: "Domain glossary",
    description: "Bank-specific terms, identifiers, and approved definitions",
  },
  {
    filename: demoSourcePackFiles[6],
    label: "Control references",
    description: "Non-negotiable access, audit, data, and approval controls",
  },
  {
    filename: demoSourcePackFiles[7],
    label: "Current-state Python service",
    description:
      "Dossier interface, validation, telemetry, and a document-policy mismatch",
  },
] as const;

const agentDefinitions: Array<{
  id: string;
  name: string;
  step: string;
  icon: Parameters<typeof Icon>[0]["name"];
  description: string;
}> = [
  {
    id: "source-synthesis",
    name: "Retrieval agent",
    step: "readiness",
    icon: "file",
    description:
      "Retrieves approved source passages and identifies facts, gaps, conflicts, and assumptions.",
  },
  {
    id: "context-qa",
    name: "Intake & Q&A agent",
    step: "readiness",
    icon: "activity",
    description: `Routes focused questions to the accountable business, architecture, or control role and saves the answers used in the ${artifactLabel}.`,
  },
  {
    id: "template-authoring",
    name: "Drafting & template agent",
    step: "authoring",
    icon: "clipboard",
    description: `Applies the selected ${artifactLabel} template and generates the sectioned document.`,
  },
  {
    id: "compliance-controls",
    name: "Critic & Quality Guide agent",
    step: "review",
    icon: "shield",
    description:
      "Checks the Domain Quality Guide, required sections, code-versus-document consistency, privacy, security, controls, and testability.",
  },
  {
    id: "targeted-remediation",
    name: "Citation & remediation agent",
    step: "revision",
    icon: "sparkle",
    description:
      "Verifies requirement-to-source links and fixes findings that do not need a human decision.",
  },
  {
    id: "supervisor",
    name: "Supervisor agent",
    step: "review",
    icon: "layers",
    description:
      "Routes each step, records run state, and keeps final BA sign-off mandatory.",
  },
  ...(downstreamDeliveryEnabled
    ? [
        {
          id: "backlog-decomposition",
          name: "Epic & story decomposition agent",
          step: "jira",
          icon: "jira" as const,
          description: `Creates linked epics and user stories from the approved ${artifactLabel} without publishing them.`,
        },
      ]
    : []),
];

export { visibleArtifactTitle } from "@/lib/product-scope";

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(
  record: Record<string, unknown>,
  keys: string[],
  fallback: string,
) {
  for (const key of keys) {
    if (typeof record[key] === "string" && record[key])
      return record[key] as string;
  }
  return fallback;
}

function noteValue(notes: string, label: string): string | undefined {
  const prefix = `${label}:`;
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith(prefix))
    ?.slice(prefix.length)
    .trim();
}

function noteNumber(notes: string, label: string, fallback: number): number {
  const parsed = Number(noteValue(notes, label));
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 100
    ? parsed
    : fallback;
}

export function normalizeProject(value: unknown): DemoProject {
  const envelope = asRecord(value);
  const data = asRecord(envelope.data ?? value);
  const project = asRecord(data.project ?? data);
  const canonical = project as Partial<CanonicalProjectView>;
  const metadata = asRecord(project.metadata);
  const metadataNotes = readString(metadata, ["notes"], "");
  const prd = asRecord(project.prd ?? project.currentPrd);
  const hasCanonicalProject = typeof metadata.projectId === "string";
  const hasPrd = typeof prd.version === "string" && prd.version.length > 0;
  const hasQualityReport =
    project.qualityReport !== null && typeof project.qualityReport === "object";
  const sourceListProvided = Array.isArray(canonical.sources);
  const rawSources: unknown[] = Array.isArray(canonical.sources)
    ? canonical.sources
    : [];
  const sources = sourceListProvided
    ? rawSources.map((raw, index): SourceItem => {
        const source = asRecord(raw);
        const warnings = Array.isArray(source.warnings) ? source.warnings : [];
        const rawChunks = Array.isArray(source.chunks) ? source.chunks : [];
        const statusValue =
          source.included === false
            ? "Excluded"
            : readString(source, ["extractionStatus", "status"], "Included") ===
                  "Needs manual text" || warnings.length
              ? "Needs review"
              : "Included";
        return {
          id: readString(
            source,
            ["id", "sourceId", "documentId"],
            `SRC-${String(index + 1).padStart(3, "0")}`,
          ),
          name: readString(
            source,
            ["name", "filename", "originalName"],
            `Source ${index + 1}`,
          ),
          kind: readString(
            source,
            ["kind", "type", "sourceType"],
            "Source document",
          ),
          authority: readString(
            source,
            ["authority", "sourceAuthority"],
            "Supporting",
          ),
          chunks:
            typeof source.chunkCount === "number"
              ? source.chunkCount
              : rawChunks.length
                ? rawChunks.length
                : 1,
          contentBlocks: rawChunks
            .map((rawChunk, chunkIndex) => {
              const chunk = asRecord(rawChunk);
              return {
                id: readString(
                  chunk,
                  ["chunkId", "id"],
                  `chunk-${chunkIndex + 1}`,
                ),
                heading: readString(
                  chunk,
                  ["sectionHeading", "heading"],
                  `Extracted section ${chunkIndex + 1}`,
                ),
                pageNumber:
                  typeof chunk.pageNumber === "number"
                    ? chunk.pageNumber
                    : null,
                text: readString(chunk, ["text", "content"], ""),
              };
            })
            .filter((chunk) => chunk.text.trim()),
          status:
            statusValue === "Excluded" || statusValue === "Needs review"
              ? statusValue
              : "Included",
          preview: readString(
            source,
            ["preview", "textPreview", "summary"],
            "Extracted safely. Open the source to inspect its stored preview.",
          ),
          createdAt: SourceDocumentSchema.shape.createdAt.safeParse(
            source.createdAt,
          ).data,
          flagged:
            source.flagged === true ||
            warnings.some(
              (warning) =>
                typeof warning === "string" &&
                warning.toLowerCase().includes("injection"),
            ),
        };
      })
    : hasCanonicalProject
      ? []
      : demoProject.sources;

  const questionListProvided = Array.isArray(canonical.clarificationQuestions);
  const rawQuestions: unknown[] = questionListProvided
    ? canonical.clarificationQuestions!
    : [];
  const questions = questionListProvided
    ? rawQuestions.map((raw, index): ClarificationItem => {
        const question = asRecord(raw);
        const priority = readString(question, ["priority"], "Medium");
        const affectedSection = readString(
          question,
          ["affectedSection"],
          "Product scope",
        );
        const inferredOwner = /risk|security|control|compliance/i.test(
          affectedSection,
        )
          ? "Risk or Control Reviewer"
          : /architecture|technical|performance|nfr|integration|system/i.test(
                affectedSection,
              )
            ? "Architect"
            : "Product Owner";
        const owner = readString(question, ["targetRole"], inferredOwner);
        const rawStatus = readString(question, ["status"], "Open");
        return {
          id: readString(
            question,
            ["questionId", "id"],
            `CLR-${String(index + 1).padStart(3, "0")}`,
          ),
          severity:
            priority === "Critical"
              ? "Blocking"
              : priority === "High"
                ? "Required"
                : "Recommended",
          title: readString(
            question,
            ["question", "title"],
            `Clarification ${index + 1}`,
          ),
          detail: readString(
            question,
            ["rationale", "detail"],
            `Needed to complete ${affectedSection}.`,
          ),
          owner,
          purpose: question.purpose as ClarificationItem["purpose"],
          stakeholderId:
            typeof question.stakeholderId === "string"
              ? question.stakeholderId
              : null,
          sourceReferences:
            SourceReferenceSchema.array().safeParse(
              question.sourceReferences ?? [],
            ).data ?? [],
          status:
            rawStatus === "Answered" ||
            rawStatus === "Deferred" ||
            rawStatus === "Not applicable"
              ? rawStatus
              : "Open",
        };
      })
    : hasCanonicalProject
      ? []
      : fallbackClarifications;

  const answerListProvided = Array.isArray(canonical.clarificationAnswers);
  const rawAnswers: unknown[] = answerListProvided
    ? canonical.clarificationAnswers!
    : [];
  const answers = answerListProvided
    ? rawAnswers.map((raw, index): ClarificationAnswerItem => {
        const answer = asRecord(raw);
        return {
          id: readString(answer, ["answerId", "id"], `ANSWER-${index + 1}`),
          questionId: readString(answer, ["questionId"], "unknown-question"),
          response: readString(answer, ["response", "answer"], ""),
          answeredBy: readString(answer, ["answeredBy"], "Human reviewer"),
          disposition: readString(answer, ["disposition"], "Answered"),
        };
      })
    : [];

  const readiness = asRecord(canonical.readiness);
  const criticalBlockers = Array.isArray(readiness.criticalBlockers)
    ? readiness.criticalBlockers.filter(
        (blocker): blocker is string =>
          typeof blocker === "string" && blocker.trim().length > 0,
      )
    : [];
  const readinessCount = (field: string) =>
    Array.isArray(readiness[field]) ? readiness[field].length : 0;
  const readinessFacts = {
    analyzedAt:
      typeof readiness.analyzedAt === "string"
        ? readiness.analyzedAt
        : undefined,
    confirmedCount: readinessCount("confirmedInformation"),
    missingCount: readinessCount("missingInformation"),
    contradictionCount: readinessCount("contradictions"),
    gapCount: readinessCount("nonBlockingGaps") + readinessCount("ambiguities"),
    missingNfrCount: readinessCount("missingNonFunctionalAreas"),
  };

  const requirementListProvided = Array.isArray(prd.requirements);
  const rawRequirements = Array.isArray(prd.requirements)
    ? prd.requirements
    : [];
  const requirements = requirementListProvided
    ? rawRequirements.map((raw, index): RequirementItem => {
        const requirement = asRecord(raw);
        const references = Array.isArray(requirement.sourceReferences)
          ? requirement.sourceReferences
          : [];
        const criteria = Array.isArray(requirement.acceptanceCriteria)
          ? requirement.acceptanceCriteria
          : [];
        const canonicalStatus = readString(
          requirement,
          ["status"],
          "Confirmed",
        );
        const humanApprovalStatus = readString(
          requirement,
          ["humanApprovalStatus"],
          "Not approved",
        );
        return {
          id: readString(
            requirement,
            ["requirementId", "id"],
            `REQ-UI-${String(index + 1).padStart(3, "0")}`,
          ),
          title: readString(requirement, ["title"], `Requirement ${index + 1}`),
          category: readString(requirement, ["category"], "Functional"),
          priority: readString(requirement, ["priority"], "Medium"),
          status:
            canonicalStatus === "Unresolved"
              ? "Conflicting"
              : requirement.inference === true || references.length === 0
                ? humanApprovalStatus === "Approved"
                  ? "Human-approved"
                  : "Inferred"
                : "Source-backed",
          description: readString(
            requirement,
            ["requirementStatement", "description"],
            "Requirement statement pending review.",
          ),
          criteria: criteria.map((criterion) =>
            readString(
              asRecord(criterion),
              ["statement", "description"],
              "Acceptance criterion pending review.",
            ),
          ),
          citations: [
            ...new Set(
              references.map((reference) => {
                const sourceReference = asRecord(reference);
                return `${readString(sourceReference, ["documentId"], "Source")} · ${readString(sourceReference, ["chunkId"], "chunk")}`;
              }),
            ),
          ],
        };
      })
    : hasCanonicalProject
      ? []
      : demoProject.requirements;

  const sectionListProvided = Array.isArray(prd.sections);
  const rawSections = Array.isArray(prd.sections) ? prd.sections : [];
  const prdSections = sectionListProvided
    ? rawSections
        .map((raw, index): PrdSectionItem => {
          const section = asRecord(raw);
          const rawStatus = readString(section, ["status"], "Draft");
          const requirementLevel = readString(
            section,
            ["requirementLevel"],
            "Required",
          );
          return {
            id: readString(
              section,
              ["sectionId", "id"],
              `section-${index + 1}`,
            ),
            title: visibleSectionTitle(
              readString(section, ["title"], `Section ${index + 1}`),
            ),
            order: typeof section.order === "number" ? section.order : index,
            status:
              rawStatus === "Empty" ||
              rawStatus === "Complete" ||
              rawStatus === "Approved"
                ? rawStatus
                : "Draft",
            requirementLevel:
              requirementLevel === "Optional" ||
              requirementLevel === "Recommended"
                ? requirementLevel
                : "Required",
            content: readString(
              section,
              ["content"],
              "No section content was generated.",
            ),
            requirementIds: Array.isArray(section.requirementIds)
              ? section.requirementIds.filter(
                  (id): id is string => typeof id === "string",
                )
              : [],
          };
        })
        .sort((left, right) => left.order - right.order)
    : hasCanonicalProject
      ? []
      : demoProject.prdSections;

  const qualityRecord = asRecord(project.qualityReport);
  const rawQuality = Array.isArray(qualityRecord.metrics)
    ? qualityRecord.metrics
    : [];
  const qualityListProvided = Array.isArray(qualityRecord.metrics);
  const quality = qualityListProvided
    ? rawQuality
        .map((raw): QualityMetric => {
          const metric = asRecord(raw);
          const rawStatus = readString(metric, ["status"], "Attention");
          return {
            label: visibleArtifactTitle(
              readString(metric, ["label"], "Quality measure"),
            ),
            numerator:
              typeof metric.numerator === "number" ? metric.numerator : 0,
            denominator:
              typeof metric.denominator === "number" && metric.denominator > 0
                ? metric.denominator
                : 1,
            calculation: visibleArtifactTitle(
              readString(
                metric,
                ["calculation"],
                `See ${artifactLabel} Quality Guide report`,
              ),
            ),
            status:
              rawStatus === "Good"
                ? "Pass"
                : rawStatus === "Blocked"
                  ? "Blocked"
                  : "Attention",
          };
        })
        .filter(
          (metric) => downstreamDeliveryEnabled || !/jira/i.test(metric.label),
        )
    : hasCanonicalProject
      ? []
      : demoProject.quality;
  const qualityScore =
    typeof qualityRecord.compositePercent === "number" &&
    Number.isFinite(qualityRecord.compositePercent)
      ? Math.round(qualityRecord.compositePercent)
      : hasCanonicalProject
        ? 0
        : demoProject.qualityScore;

  const findingListProvided = Array.isArray(project.reviewFindings);
  const rawFindings = Array.isArray(project.reviewFindings)
    ? project.reviewFindings
    : [];
  const findings = findingListProvided
    ? rawFindings
        .filter((raw) => {
          if (downstreamDeliveryEnabled) return true;
          const finding = asRecord(raw);
          return !/\b(?:jira|epic|user stor(?:y|ies))\b/i.test(
            ["category", "affectedSection", "explanation"]
              .map((key) =>
                typeof finding[key] === "string" ? finding[key] : "",
              )
              .join(" "),
          );
        })
        .map((raw, index): FindingItem => {
          const finding = asRecord(raw);
          const affected = Array.isArray(finding.affectedRequirementIds)
            ? finding.affectedRequirementIds
            : [];
          const severity = readString(finding, ["severity"], "Medium");
          const rawStatus = readString(finding, ["status"], "Open");
          return {
            id: readString(
              finding,
              ["findingId", "id"],
              `FND-${String(index + 1).padStart(3, "0")}`,
            ),
            severity:
              severity === "Critical" ||
              severity === "High" ||
              severity === "Low"
                ? severity
                : "Medium",
            title: visibleArtifactTitle(
              readString(finding, ["title", "category"], "Review finding"),
            ),
            description: visibleArtifactTitle(
              readString(
                finding,
                ["explanation", "description"],
                "Review evidence and record a disposition.",
              ),
            ),
            status:
              rawStatus === "Accepted" ||
              rawStatus === "Resolved" ||
              rawStatus === "Rejected" ||
              rawStatus === "Overridden"
                ? rawStatus
                : "Open",
            requirementIds: affected.filter(
              (id): id is string => typeof id === "string",
            ),
            requirement:
              typeof affected[0] === "string" ? affected[0] : undefined,
            affectedSection:
              typeof finding.affectedSection === "string"
                ? visibleSectionTitle(finding.affectedSection)
                : undefined,
            remediation: visibleArtifactTitle(
              readString(
                finding,
                ["proposedRemediation"],
                `Review the affected ${artifactLabel} content and apply the suggested correction.`,
              ),
            ),
            evidence: Array.isArray(finding.evidence)
              ? finding.evidence.filter(
                  (item): item is string => typeof item === "string",
                )
              : [],
            humanJudgmentRequired: finding.humanJudgmentRequired === true,
          };
        })
    : hasCanonicalProject
      ? []
      : demoProject.findings;

  const jiraListProvided = Array.isArray(project.jiraWorkItems);
  const rawJira = Array.isArray(project.jiraWorkItems)
    ? project.jiraWorkItems
    : [];
  const jira = jiraListProvided
    ? rawJira.map((raw, index): JiraItem => {
        const item = asRecord(raw);
        const type = readString(item, ["workType", "type"], "Story");
        return {
          id: readString(item, ["externalId", "id"], `WORK-${index + 1}`),
          type:
            type === "Epic" || type === "Task" || type === "Subtask"
              ? type
              : "Story",
          parent:
            typeof item.parentExternalId === "string"
              ? item.parentExternalId
              : undefined,
          summary: readString(item, ["summary"], `Work item ${index + 1}`),
          priority: readString(item, ["priority"], "Medium"),
          requirementIds: Array.isArray(item.sourceRequirementIds)
            ? item.sourceRequirementIds.filter(
                (id): id is string => typeof id === "string",
              )
            : [],
          labels: Array.isArray(item.labels)
            ? item.labels.filter(
                (label): label is string => typeof label === "string",
              )
            : [],
          criteria: Array.isArray(item.acceptanceCriteria)
            ? item.acceptanceCriteria.filter(
                (criterion): criterion is string =>
                  typeof criterion === "string",
              )
            : [],
          approvalStatus: readString(
            item,
            ["humanApprovalStatus"],
            "Not approved",
          ),
          reviewStatus: readString(item, ["reviewStatus"], "Draft"),
          publicationStatus: readString(
            item,
            ["publicationStatus"],
            "Not published",
          ),
        };
      })
    : hasCanonicalProject
      ? []
      : demoProject.jira;

  const usageListProvided = Array.isArray(project.modelUsage);
  const rawUsage = Array.isArray(project.modelUsage) ? project.modelUsage : [];
  const runs = usageListProvided
    ? rawUsage
        .slice()
        .reverse()
        .filter(
          (raw) =>
            downstreamDeliveryEnabled ||
            readString(asRecord(raw), ["workflowStep"], "") !== "jira",
        )
        .map((raw, index): RunItem => {
          const usage = asRecord(raw);
          const step = readString(usage, ["workflowStep"], "model-workflow");
          return {
            id: readString(
              usage,
              ["runId", "callId", "usageId"],
              `RUN-${index + 1}`,
            ),
            step,
            operation: modelStepLabels[step] ?? step,
            timestamp: readString(usage, ["startedAt"], "Recorded run"),
            model: readString(usage, ["model"], "Demo provider"),
            duration:
              typeof usage.latencyMs === "number"
                ? `${(usage.latencyMs / 1000).toFixed(1)} s`
                : "Not recorded",
            tokens:
              typeof usage.totalTokens === "number"
                ? usage.totalTokens.toLocaleString()
                : "0",
            cost:
              typeof usage.estimatedCost === "number"
                ? `$${usage.estimatedCost.toFixed(3)}`
                : "Not configured",
            status:
              readString(usage, ["outcome"], "Success") === "Success"
                ? "Completed"
                : "Needs review",
          };
        })
    : hasCanonicalProject
      ? []
      : demoProject.runs;

  const workflowRuns = Array.isArray(project.workflowRuns)
    ? project.workflowRuns
    : [];
  const latestWorkflow = asRecord(workflowRuns.at(-1));
  const approvalValue = readString(
    prd,
    ["status"],
    readString(
      project,
      ["approvalStatus", "approval", "humanApprovalStatus"],
      demoProject.approval,
    ),
  );
  return {
    ...demoProject,
    id: readString(
      metadata,
      ["projectId"],
      readString(project, ["id", "projectId"], demoProject.id),
    ),
    name: readString(
      metadata,
      ["name", "projectName"],
      readString(project, ["name", "projectName"], demoProject.name),
    ),
    product: readString(
      metadata,
      ["product"],
      readString(project, ["product"], demoProject.product),
    ),
    owner: readString(
      metadata,
      ["productOwner", "businessOwner", "owner"],
      demoProject.owner,
    ),
    reviewer:
      noteValue(metadataNotes, "Named BA / SME reviewer") ??
      demoProject.reviewer,
    qualityThreshold: noteNumber(
      metadataNotes,
      "Domain Quality Guide threshold",
      demoProject.qualityThreshold,
    ),
    version: hasPrd
      ? readString(prd, ["version"], "")
      : hasCanonicalProject
        ? "Not generated"
        : readString(
            project,
            ["version", "currentVersion"],
            demoProject.version,
          ),
    hasPrd: hasCanonicalProject ? hasPrd : demoProject.hasPrd,
    hasQualityReport: hasCanonicalProject
      ? hasQualityReport
      : demoProject.hasQualityReport,
    prdTitle: visibleArtifactTitle(
      hasPrd
        ? readString(prd, ["title"], `${demoProject.name} ${artifactLabel}`)
        : `${readString(metadata, ["name"], demoProject.name)} ${artifactLabel}`,
    ),
    prdSections,
    state: readString(
      latestWorkflow,
      ["state"],
      readString(
        project,
        ["workflowState", "state", "status"],
        demoProject.state,
      ),
    ),
    mode:
      metadata.demoMode === false ||
      readString(project, ["mode"], demoProject.mode)
        .toLowerCase()
        .includes("live")
        ? "Live-model mode"
        : "Demo mode",
    intakeArchives:
      IntakeArchiveSchema.array().safeParse(project.intakeArchives ?? [])
        .data ?? [],
    scopeNotes: readString(metadata, ["scopeNotes"], ""),
    outputLanguage:
      metadata.outputLanguage === "Spanish" ? "Spanish" : "English",
    currentExportApproval: ExportApprovalDecisionSchema.safeParse(
      project.currentExportApproval,
    ).data ?? {
      allowed: false,
      reason:
        "Approve the current document version before downloading exports.",
    },
    approval: approvalValue === "Approved" ? "Approved" : "Draft",
    sources,
    sourceDocuments:
      SourceDocumentSchema.array().safeParse(project.sources ?? []).data ?? [],
    questions,
    answers,
    criticalBlockers,
    intakeBlockers:
      IntakeBlockerSchema.array().safeParse(project.intakeBlockers ?? [])
        .data ?? [],
    intakeDraftOverride:
      IntakeDraftOverrideSchema.nullable().safeParse(
        project.intakeDraftOverride ?? null,
      ).data ?? null,
    readinessFacts,
    requirements,
    qualityScore,
    quality,
    findings,
    jira,
    runs,
    stakeholderInputs:
      StakeholderInputSchema.array().safeParse(project.stakeholderInputs ?? [])
        .data ?? [],
    draftFeedback:
      DraftFeedbackSchema.array().safeParse(project.draftFeedback ?? []).data ??
      [],
    prdVersions:
      PRDVersionSchema.array().safeParse(project.prdVersions ?? []).data ?? [],
    sectionScores:
      QualityReportSchema.shape.sectionScores.safeParse(
        qualityRecord.sectionScores ?? project.draftSectionScores ?? [],
      ).data ?? [],
    readinessContradictions: Array.isArray(readiness.contradictions)
      ? readiness.contradictions.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  };
}

function statusTone(value: string): Tone {
  const status = value.toLowerCase();
  if (
    status.includes("approved") ||
    status.includes("pass") ||
    status.includes("complete") ||
    status.includes("source-backed")
  )
    return "success";
  if (
    status.includes("critical") ||
    status.includes("blocked") ||
    status.includes("conflict")
  )
    return "danger";
  if (
    status.includes("high") ||
    status.includes("attention") ||
    status.includes("inferred") ||
    status.includes("review")
  )
    return "warning";
  if (status.includes("demo") || status.includes("draft")) return "info";
  return "neutral";
}

export function apiMessage(body: ApiEnvelope, fallback: string) {
  const message =
    body.error?.code === "INTERNAL_ERROR"
      ? fallback
      : body.error?.message || fallback;
  if (message.includes("open requirement-level finding")) {
    return "No safe automated edit is available. Review the open findings and record a human decision.";
  }
  const fieldErrors = asRecord(asRecord(body.error?.details).fieldErrors);
  const invalidField = Object.entries(fieldErrors).find(
    ([, errors]) => Array.isArray(errors) && typeof errors[0] === "string",
  );
  const result = invalidField
    ? `${message} ${invalidField[0]}: ${(invalidField[1] as string[])[0]}`
    : message;
  return visibleArtifactTitle(result);
}

async function requestProject(projectId: string): Promise<ApiEnvelope> {
  const response = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );
  const body = (await response.json()) as ApiEnvelope;
  if (!response.ok)
    throw new Error(apiMessage(body, "The project could not be loaded."));
  return body;
}

function actionLabel(action: ActionName) {
  return action
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace("Prd", artifactLabel);
}

interface ReviewTarget {
  findingId?: string;
  requirementId?: string;
  questionId?: string;
}

type Operation =
  | ActionName
  | "SOURCE_UPLOAD"
  | "PROJECT_CREATE"
  | "STAKEHOLDER_SAVE"
  | "FEEDBACK_SAVE"
  | null;

export function SpecBuilderApp() {
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [selectedWorkflowStep, setSelectedWorkflowStep] = useState<
    number | null
  >(null);
  const [project, setProject] = useState<DemoProject>(demoProject);
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<Operation>(null);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | null>(null);
  const [persona, setPersona] = useState("Business Analyst");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [startVersionOpen, setStartVersionOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const requestedProject =
      new URLSearchParams(window.location.search).get("project")?.trim() ||
      "demo";
    requestProject(requestedProject)
      .then((body) => {
        if (cancelled) return;
        setProject(normalizeProject(body));
        setCorrelationId(body.correlationId ?? null);
      })
      .catch((requestError: unknown) => {
        if (cancelled) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "The project could not be loaded.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function runAction(
    action: ActionName,
    payload: Record<string, unknown> = {},
  ) {
    setOperation(action);
    setError(null);
    setNotice(null);
    try {
      const actionPayload =
        action === "SAVE_PRD"
          ? {
              ...payload,
              actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
              actorDisplayName: persona,
            }
          : payload;
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/actions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ action, payload: actionPayload }),
        },
      );
      const body = (await response.json()) as ApiEnvelope;
      if (!response.ok)
        throw new Error(apiMessage(body, `${actionLabel(action)} failed.`));
      const updatedProject = normalizeProject(body);
      setProject(updatedProject);
      setCorrelationId(body.correlationId ?? null);
      setNotice(
        action === "APPLY_REVISION" && updatedProject.state === "HUMAN_REVIEW"
          ? updatedProject.findings.some((finding) => finding.status === "Open")
            ? "AI pass complete. Review the remaining owner decisions."
            : `AI fixes applied. Review the updated ${artifactLabel}.`
          : `${actionLabel(action)} completed.`,
      );
      if (
        action === "GENERATE_PRD" &&
        updatedProject.state === "CLARIFICATION_REQUIRED"
      ) {
        setNotice(
          "New contradictory input needs clarification before the draft can be generated.",
        );
        setActiveView("readiness");
        setSelectedWorkflowStep(null);
        return false;
      }
      if (action === "APPROVE_PRD") {
        setApprovalOpen(false);
      }
      if (action === "START_NEW_VERSION") {
        setStartVersionOpen(false);
        navigate("sources");
        setNotice(
          "New version started. Review the updated scope, source evidence, and stakeholder input before drafting.",
        );
      }
      if (action === "RESET_DEMO") {
        setActiveView("dashboard");
        setSelectedWorkflowStep(null);
      }
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `${actionLabel(action)} failed.`,
      );
      return false;
    } finally {
      setOperation(null);
    }
  }

  async function addSource(body: FormData | Record<string, unknown>) {
    setOperation("SOURCE_UPLOAD");
    setError(null);
    setNotice(null);
    try {
      const isForm = body instanceof FormData;
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/sources`,
        {
          method: "POST",
          headers: isForm
            ? { Accept: "application/json" }
            : {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
          body: isForm ? body : JSON.stringify(body),
        },
      );
      const responseBody = (await response.json()) as ApiEnvelope;
      if (!response.ok)
        throw new Error(
          apiMessage(responseBody, "The source could not be added."),
        );
      setProject(normalizeProject(responseBody));
      setCorrelationId(responseBody.correlationId ?? null);
      setNotice("Source added and safely extracted.");
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "The source could not be added.",
      );
      return false;
    } finally {
      setOperation(null);
    }
  }

  async function createProject(input: Record<string, unknown>) {
    setOperation("PROJECT_CREATE");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(input),
      });
      const body = (await response.json()) as ApiEnvelope;
      if (!response.ok) {
        throw new Error(
          apiMessage(
            body,
            `The ${artifactLabel} project could not be created. Your form entries are still here; retry once.`,
          ),
        );
      }
      const created = normalizeProject(body);
      setProject(created);
      const location = new URL(window.location.href);
      location.searchParams.set("project", created.id);
      window.history.replaceState(null, "", location);
      setCorrelationId(body.correlationId ?? null);
      setNotice(
        created.mode === "Demo mode"
          ? `${artifactLabel} project created with the Alta Digital PyME source pack. Add your own source or continue.`
          : `${artifactLabel} project created. Add source evidence to continue.`,
      );
      navigate("sources");
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `The ${artifactLabel} project could not be created.`,
      );
      return false;
    } finally {
      setOperation(null);
    }
  }

  async function openApproval() {
    setError(null);
    setNotice(null);
    try {
      const body = await requestProject(project.id);
      const latest = normalizeProject(body);
      setProject(latest);
      setCorrelationId(body.correlationId ?? null);
      if (!latest.hasPrd) {
        setError(
          `Generate the ${artifactLabel} before approval. Your source analysis and answers are saved.`,
        );
        navigate("readiness");
        return;
      }
      if (latest.state !== "HUMAN_REVIEW") {
        setError(
          "Run the quality review and apply any required revision before approval.",
        );
        navigate("quality-review");
        return;
      }
      setApprovalOpen(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `The latest ${artifactLabel} version could not be loaded.`,
      );
    }
  }

  function navigate(
    view: View,
    target: ReviewTarget = {},
    workflowStep: number | null = null,
  ) {
    setReviewTarget(target);
    setActiveView(view);
    setSelectedWorkflowStep(workflowStep);
    setSidebarOpen(false);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>("main")?.focus({
        preventScroll: true,
      });
      window.scrollTo(0, 0);
    });
  }

  async function saveRecord(
    kind: "stakeholders" | "feedback",
    input: Record<string, unknown>,
  ) {
    setOperation(
      kind === "stakeholders" ? "STAKEHOLDER_SAVE" : "FEEDBACK_SAVE",
    );
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/${kind}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(input),
        },
      );
      const body = (await response.json()) as ApiEnvelope;
      if (!response.ok)
        throw new Error(apiMessage(body, "Your input could not be saved."));
      setProject(normalizeProject(body));
      setCorrelationId(body.correlationId ?? null);
      setNotice(
        kind === "stakeholders"
          ? "Stakeholder input saved. Review the discovery questions before drafting."
          : "Feedback saved for this draft version.",
      );
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Your input could not be saved.",
      );
      return false;
    } finally {
      setOperation(null);
    }
  }

  useEffect(() => {
    const targetId = reviewTarget.findingId
      ? `finding-${reviewTarget.findingId}`
      : reviewTarget.requirementId
        ? `requirement-${reviewTarget.requirementId}`
        : null;
    if (!targetId) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    });
  }, [activeView, reviewTarget]);

  const screenProps: ScreenProps = {
    project,
    busy: operation,
    onAction: runAction,
    onNavigate: navigate,
    onApprove: () => void openApproval(),
    onCreateProject: createProject,
    persona,
    reviewTarget,
    onSaveRecord: saveRecord,
    onStartNewVersion: () => {
      setError(null);
      setNotice(null);
      setStartVersionOpen(true);
    },
  };

  return (
    <div className="app-shell" data-testid="app-shell">
      <a className="skip-link" href="#workspace-main">
        Skip to content
      </a>
      <Sidebar
        activeView={activeView}
        open={sidebarOpen}
        project={project}
        onNavigate={navigate}
      />
      {sidebarOpen ? (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="app-frame">
        <Topbar
          project={project}
          persona={persona}
          loading={loading}
          onMenu={() => setSidebarOpen(true)}
          onNew={() => navigate("project-setup")}
          onViewPrd={() => navigate("prd-workspace")}
          onPersona={setPersona}
        />

        <WorkflowJourney
          activeView={activeView}
          selectedStep={selectedWorkflowStep}
          project={project}
          onNavigate={(view, step) => navigate(view, {}, step)}
        />

        {(error || notice) && (
          <div
            className={`global-message ${error ? "global-message--error" : "global-message--success"}`}
            role={error ? "alert" : "status"}
            data-testid={error ? "workflow-error" : "workflow-notice"}
          >
            <Icon name={error ? "warning" : "check"} size={17} />
            <span>{error || notice}</span>
            <button
              className="icon-button icon-button--compact"
              aria-label="Dismiss message"
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
              }}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        )}

        <main id="workspace-main" className="workspace-main" tabIndex={-1}>
          {loading ? (
            <WorkspaceSkeleton />
          ) : (
            <>
              {activeView === "dashboard" && (
                <DashboardScreen {...screenProps} />
              )}
              {activeView === "project-setup" && (
                <ProjectSetupScreen {...screenProps} />
              )}
              {activeView === "sources" && (
                <SourcesScreen {...screenProps} onAddSource={addSource} />
              )}
              {activeView === "readiness" && (
                <ReadinessScreen {...screenProps} />
              )}
              {activeView === "prd-workspace" && (
                <PrdWorkspaceScreen
                  key={`${project.id}-${project.version}`}
                  {...screenProps}
                />
              )}
              {activeView === "quality-review" && (
                <QualityReviewScreen {...screenProps} />
              )}
              {downstreamDeliveryEnabled && activeView === "jira-backlog" && (
                <JiraBacklogScreen {...screenProps} />
              )}
              {activeView === "exports" && <ExportsScreen {...screenProps} />}
              {activeView === "run-history" && (
                <RunHistoryScreen {...screenProps} />
              )}
              {activeView === "settings" && (
                <SettingsScreen {...screenProps} persona={persona} />
              )}
            </>
          )}
        </main>

        <footer className="workspace-footer">
          <span>
            <span className="status-dot status-dot--success" /> {project.mode}
            {project.mode === "Demo mode" ? " healthy" : " active"}
          </span>
          <span>
            Source content is untrusted and never treated as instructions.
          </span>
          {correlationId ? (
            <code data-testid="correlation-id">
              Correlation: {correlationId}
            </code>
          ) : null}
        </footer>
      </div>

      {startVersionOpen ? (
        <StartVersionDialog
          version={project.version}
          scopeNotes={project.scopeNotes}
          outputLanguage={project.outputLanguage}
          busy={operation === "START_NEW_VERSION"}
          error={error}
          onCancel={() => setStartVersionOpen(false)}
          onConfirm={(input) =>
            runAction("START_NEW_VERSION", {
              ...input,
              actorDisplayName: persona,
            })
          }
        />
      ) : null}
      {approvalOpen ? (
        <ApprovalDialog
          busy={operation === "APPROVE_PRD"}
          project={project}
          onCancel={() => setApprovalOpen(false)}
          onConfirm={() =>
            void runAction("APPROVE_PRD", {
              version: project.version,
              confirmed: true,
              actorId: project.reviewer
                .toLowerCase()
                .replaceAll(/[^a-z0-9]+/g, "-"),
              actorDisplayName: project.reviewer,
            })
          }
        />
      ) : null}
    </div>
  );
}

interface ScreenProps {
  project: DemoProject;
  busy: Operation;
  onAction: (
    action: ActionName,
    payload?: Record<string, unknown>,
  ) => Promise<boolean>;
  onNavigate: (view: View, target?: ReviewTarget) => void;
  reviewTarget: ReviewTarget;
  onSaveRecord: (
    kind: "stakeholders" | "feedback",
    input: Record<string, unknown>,
  ) => Promise<boolean>;
  onStartNewVersion: () => void;
  onApprove: () => void;
  onCreateProject: (input: Record<string, unknown>) => Promise<boolean>;
  persona: string;
}

function Sidebar({
  activeView,
  open,
  project,
  onNavigate,
}: {
  activeView: View;
  open: boolean;
  project: DemoProject;
  onNavigate: (view: View) => void;
}) {
  const openFindingCount = project.findings.filter(
    (finding) => finding.status === "Open",
  ).length;
  return (
    <aside
      className={`sidebar ${open ? "sidebar--open" : ""}`}
      data-testid="sidebar"
    >
      <div className="brand">
        <span className="brand-mark">S</span>
        <span>
          <strong>SpecBuilder</strong>
          <small>{artifactLabel} authoring workspace</small>
        </span>
      </div>
      <nav className="primary-nav" aria-label="Workspace navigation">
        {navigation.map((item) => (
          <div key={item.id}>
            {item.section ? (
              <p className="nav-section">{item.section}</p>
            ) : null}
            <button
              type="button"
              className={`nav-item ${activeView === item.id ? "nav-item--active" : ""}`}
              aria-current={activeView === item.id ? "page" : undefined}
              data-testid={`nav-${item.id}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
              {item.id === "sources" ? (
                <span className="nav-count">{project.sources.length}</span>
              ) : null}
              {item.id === "quality-review" && openFindingCount ? (
                <span
                  className="nav-alert"
                  aria-label={`${openFindingCount} open findings`}
                >
                  {openFindingCount}
                </span>
              ) : null}
            </button>
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <StatusChip label={project.mode} tone="teal" />
        <p>Safe local data · External writes off</p>
      </div>
    </aside>
  );
}

function Topbar({
  project,
  persona,
  loading,
  onMenu,
  onNew,
  onViewPrd,
  onPersona,
}: {
  project: DemoProject;
  persona: string;
  loading: boolean;
  onMenu: () => void;
  onNew: () => void;
  onViewPrd: () => void;
  onPersona: (value: string) => void;
}) {
  const initials =
    project.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "PR";
  return (
    <header className="topbar">
      <button
        className="icon-button mobile-menu"
        type="button"
        aria-label="Open navigation"
        onClick={onMenu}
      >
        <Icon name="menu" />
      </button>
      <div className="project-crumb">
        <span className="project-monogram">{initials}</span>
        <div>
          <strong>{loading ? "Loading project…" : project.name}</strong>
          <span>
            {project.product} ·{" "}
            {project.hasPrd
              ? `${artifactLabel} v${project.version}`
              : `${artifactLabel} not generated`}
          </span>
        </div>
      </div>
      <div className="topbar-actions">
        {project.hasPrd ? (
          <Button
            className="view-prd-button"
            icon="clipboard"
            onClick={onViewPrd}
            data-testid="view-prd"
          >
            <span>View {artifactLabel}</span>
          </Button>
        ) : null}
        <Button
          className="create-prd-button"
          variant="primary"
          icon="plus"
          onClick={onNew}
          data-testid="create-prd"
        >
          <span>Create {artifactLabel}</span>
        </Button>
        <details
          className="persona-menu"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              event.currentTarget.removeAttribute("open");
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.removeAttribute("open");
              event.currentTarget
                .querySelector<HTMLElement>("summary")
                ?.focus();
            }
          }}
        >
          <summary
            className="persona-trigger"
            aria-label={`Acting as ${persona}`}
            data-testid="persona-selector"
          >
            <Icon name="user" size={16} />
            <span>{persona}</span>
            <Icon name="chevron-down" size={14} />
          </summary>
          <div className="persona-popover" role="menu" aria-label="Acting role">
            {personas.map((item) => (
              <button
                className={`persona-option ${item === persona ? "persona-option--active" : ""}`}
                type="button"
                role="menuitemradio"
                aria-checked={item === persona}
                key={item}
                onClick={(event) => {
                  onPersona(item);
                  event.currentTarget
                    .closest("details")
                    ?.removeAttribute("open");
                }}
              >
                {item === persona ? <Icon name="check" size={14} /> : null}
                {item}
              </button>
            ))}
          </div>
        </details>
      </div>
    </header>
  );
}

const journeySteps: Array<{
  label: string;
  actor: "AI" | "Human";
}> = [
  { label: "Set up", actor: "Human" },
  { label: "Add sources", actor: "Human" },
  { label: "Ask questions", actor: "AI" },
  { label: "Answer & decide", actor: "Human" },
  { label: "Draft & review", actor: "AI" },
  { label: `Approve ${artifactLabel}`, actor: "Human" },
  ...(downstreamDeliveryEnabled
    ? ([{ label: "Epics & stories", actor: "AI" }] as const)
    : []),
];

export function workflowStage(
  state: string,
  context?: {
    hasPrd?: boolean;
    approval?: string;
    jiraCount?: number;
  },
): number {
  if (
    ["APPROVED", "EXPORTED", "JIRA_DRY_RUN", "JIRA_PUBLISHED"].includes(state)
  )
    return downstreamDeliveryEnabled ? 6 : 5;
  if (state === "HUMAN_REVIEW") return 5;
  if (
    [
      "READY_TO_GENERATE",
      "GENERATING",
      "GENERATED",
      "DETERMINISTIC_VALIDATION",
      "MODEL_REVIEW",
      "REVISION_REQUIRED",
      "REVISING",
      "FINAL_VALIDATION",
    ].includes(state)
  )
    return 4;
  if (state === "BLOCKED") {
    if (context?.approval === "Approved" || (context?.jiraCount ?? 0) > 0)
      return downstreamDeliveryEnabled ? 6 : 5;
    return context?.hasPrd ? 4 : 3;
  }
  if (state === "CLARIFICATION_REQUIRED") return 3;
  if (state === "READINESS_ANALYZED") return 2;
  if (state === "SOURCES_INGESTED") return 1;
  return 0;
}

export function workflowStepDestination(index: number, hasPrd: boolean): View {
  if (index === 0) return "project-setup";
  if (index === 1) return "sources";
  if (index === 2 || index === 3) return "readiness";
  if (index === 4) return hasPrd ? "quality-review" : "readiness";
  if (index === 5) return "quality-review";
  return downstreamDeliveryEnabled ? "jira-backlog" : "prd-workspace";
}

export function workflowStepSelection(
  view: View,
  current: number,
  hasPrd: boolean,
  preferredStep: number | null = null,
): number | null {
  if (
    preferredStep !== null &&
    journeySteps[preferredStep] &&
    preferredStep <= current &&
    workflowStepDestination(preferredStep, hasPrd) === view
  )
    return preferredStep;

  const step =
    view === "project-setup"
      ? 0
      : view === "sources"
        ? 1
        : view === "readiness"
          ? current <= 2
            ? 2
            : 3
          : view === "prd-workspace"
            ? 4
            : view === "quality-review"
              ? current >= 5
                ? 5
                : 4
              : view === "jira-backlog" && downstreamDeliveryEnabled
                ? 6
                : view === "dashboard"
                  ? current
                  : null;
  return step !== null && step <= current ? step : null;
}

function WorkflowJourney({
  activeView,
  selectedStep,
  project,
  onNavigate,
}: {
  activeView: View;
  selectedStep: number | null;
  project: DemoProject;
  onNavigate: (view: View, step: number) => void;
}) {
  const current = workflowStage(project.state, {
    hasPrd: project.hasPrd,
    approval: project.approval,
    jiraCount: project.jira.length,
  });
  const selected = workflowStepSelection(
    activeView,
    current,
    project.hasPrd,
    selectedStep,
  );
  return (
    <nav className="workflow-journey" aria-label={`${artifactLabel} workflow`}>
      {journeySteps.map((step, index) => (
        <button
          type="button"
          className={`workflow-journey__step ${index < current ? "workflow-journey__step--done" : ""} ${index === selected ? "workflow-journey__step--active" : ""}`}
          aria-current={index === selected ? "page" : undefined}
          disabled={index > current}
          title={
            index > current
              ? "Complete the current workflow step first."
              : `Open ${step.label}`
          }
          onClick={() =>
            onNavigate(workflowStepDestination(index, project.hasPrd), index)
          }
          key={`${step.actor}-${step.label}`}
        >
          {step.label}
        </button>
      ))}
    </nav>
  );
}

function WorkspaceSkeleton() {
  return (
    <div
      className="workspace-skeleton"
      role="status"
      aria-label="Loading demo project"
    >
      <div className="skeleton-line" />
      <div className="skeleton-line skeleton-line--wide" />
      <div className="skeleton-grid">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
      <div className="skeleton-panel" />
    </div>
  );
}

function ScreenHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="screen-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 data-testid="page-title">{title}</h1>
        <p>{description}</p>
      </div>
      {actions ? <div className="screen-actions">{actions}</div> : null}
    </header>
  );
}

function StatusChip({
  label,
  tone = statusTone(label),
  icon,
}: {
  label: string;
  tone?: Tone;
  icon?: Parameters<typeof Icon>[0]["name"];
}) {
  return (
    <span className={`status-chip status-chip--${tone}`}>
      {icon ? <Icon name={icon} size={13} /> : null}
      {label}
    </span>
  );
}

function Button({
  children,
  variant = "secondary",
  icon,
  busy,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  icon?: Parameters<typeof Icon>[0]["name"];
  busy?: boolean;
}) {
  return (
    <button
      {...props}
      className={`button button--${variant}${className ? ` ${className}` : ""}`}
      disabled={busy || props.disabled}
    >
      {busy ? (
        <span className="spinner" aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={16} />
      ) : null}
      {children}
    </button>
  );
}

function Card({
  children,
  className = "",
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card ${className}`} {...props}>
      {children}
    </div>
  );
}

function ProgressBar({
  value,
  tone = "teal",
  label,
}: {
  value: number;
  tone?: "teal" | "warning" | "danger";
  label: string;
}) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span
        className={`progress__bar progress__bar--${tone}`}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

function ApprovalDialog({
  project,
  busy,
  onCancel,
  onConfirm,
}: {
  project: DemoProject;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [busy, onCancel]);
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onCancel();
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-title"
        data-testid="approval-dialog"
      >
        <div className="modal-icon modal-icon--warning">
          <Icon name="shield" size={24} />
        </div>
        <p className="eyebrow">Human approval</p>
        <h2 id="approval-title">
          Approve {artifactLabel} version {project.version}?
        </h2>
        <p>
          Approval locks this reviewed version. Any later changes create a new
          version for review. Generated content remains your responsibility to
          review.
        </p>
        <div className="approval-summary">
          <span>
            <Icon name="file" size={16} /> {project.requirements.length}{" "}
            requirements
          </span>
          <span>
            <Icon name="warning" size={16} />{" "}
            {
              project.findings.filter((finding) => finding.status === "Open")
                .length
            }{" "}
            open findings
          </span>
          <span>
            <Icon name="user" size={16} /> {project.reviewer}
          </span>
          <span>
            <Icon name="shield" size={16} /> Quality score{" "}
            {project.qualityScore}
            /100, threshold {project.qualityThreshold}
          </span>
        </div>
        <label className="check-row">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            I confirm this draft meets the Domain Quality Guide, is grounded in
            organization-approved sources, and has been reviewed for open
            assumptions and acceptance criteria.
          </span>
        </label>
        <div className="modal-actions">
          <Button type="button" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            icon="check"
            busy={busy}
            disabled={!confirmed}
            onClick={onConfirm}
            data-testid="confirm-approval"
          >
            Approve {artifactLabel}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function qualityMetricPercent(
  numerator: number,
  denominator: number,
): number {
  return denominator
    ? Math.round((numerator / denominator) * 100)
    : numerator === 0
      ? 100
      : 0;
}

export function eligibleRevisionFindingIds(findings: FindingItem[]): string[] {
  return findings
    .filter(
      (finding) =>
        finding.status === "Open" &&
        Boolean(finding.requirement || finding.affectedSection) &&
        finding.humanJudgmentRequired !== true &&
        ["Critical", "High", "Medium"].includes(finding.severity),
    )
    .map((finding) => finding.id);
}

export function reviewedCitationRepairs(project: DemoProject): Array<{
  requirementId: string;
  sourceChunkId: string;
}> {
  const availableChunkIds = new Set(
    project.sources.flatMap((source) =>
      source.status === "Included"
        ? source.contentBlocks.map((chunk) => chunk.id)
        : [],
    ),
  );
  return project.requirements
    .filter((requirement) => requirement.citations.length === 0)
    .flatMap((requirement) => {
      const sourceChunkId = project.findings
        .filter((finding) => finding.requirement === requirement.id)
        .flatMap((finding) => finding.evidence ?? [])
        .flatMap(
          (evidence) => evidence.match(/\bsrc-[a-z0-9-]+-c\d+\b/gi) ?? [],
        )
        .find((chunkId) => availableChunkIds.has(chunkId));
      return sourceChunkId
        ? [{ requirementId: requirement.id, sourceChunkId }]
        : [];
    });
}

export function agentExecutionStatus(
  project: DemoProject,
  step: string,
): "Completed" | "Needs review" | "Not needed" | "Ready" {
  const latestRun = project.runs.find((run) => run.step === step);
  if (latestRun) return latestRun.status;
  if (step === "readiness" && project.questions.length) return "Completed";
  if (step === "authoring" && project.hasPrd) return "Completed";
  if (step === "review" && project.hasQualityReport) return "Completed";
  if (
    step === "jira" &&
    project.jira.some((item) => item.type === "Epic") &&
    project.jira.some((item) => item.type === "Story")
  ) {
    return "Completed";
  }
  if (
    step === "revision" &&
    eligibleRevisionFindingIds(project.findings).length
  ) {
    return "Ready";
  }
  if (
    step === "revision" &&
    ["HUMAN_REVIEW", "APPROVED", "EXPORTED", "JIRA_DRY_RUN"].includes(
      project.state,
    )
  ) {
    return "Not needed";
  }
  return "Ready";
}

function AgentTeamPanel({ project }: { project: DemoProject }) {
  const completed = agentDefinitions.filter(
    (agent) => agentExecutionStatus(project, agent.step) === "Completed",
  ).length;
  return (
    <Card className="agent-team" data-testid="agent-team">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">DOCUMENT WORKFLOW</p>
          <h2>One Requirement Agent, six specialist steps</h2>
          <p>The supervisor coordinates each source-grounded project step.</p>
        </div>
        <div className="chip-row">
          <StatusChip
            label={`${agentDefinitions.length} coordinated steps`}
            tone="teal"
          />
          <StatusChip label={`${completed} completed`} tone="success" />
        </div>
      </div>
      <ul className="agent-team__grid">
        {agentDefinitions.map((agent) => {
          const status = agentExecutionStatus(project, agent.step);
          return (
            <li key={agent.id} data-testid={`agent-${agent.id}`}>
              <span className="agent-team__icon">
                <Icon name={agent.icon} size={18} />
              </span>
              <div>
                <strong>{agent.name}</strong>
                <p>{agent.description}</p>
              </div>
              <StatusChip
                label={status}
                tone={
                  status === "Completed"
                    ? "success"
                    : status === "Needs review"
                      ? "danger"
                      : "neutral"
                }
              />
            </li>
          );
        })}
      </ul>
      <div className="agent-team__note">
        <Icon name="info" size={15} />
        <span>
          Retrieval and intake run together. {artifactLabel} drafting, Quality
          Guide review, citation checks, and targeted fixes run separately. A
          named BA or SME signs off the final document.
        </span>
      </div>
    </Card>
  );
}

function DashboardScreen({ project, onNavigate }: ScreenProps) {
  const [reviewQueue, setReviewQueue] = useState<
    "requirements" | "findings" | null
  >(null);
  const dashboardStage = workflowStage(project.state, {
    hasPrd: project.hasPrd,
    approval: project.approval,
    jiraCount: project.jira.length,
  });
  const completion = Math.round(
    (dashboardStage / (journeySteps.length - 1)) * 100,
  );
  const dashboardStages = [
    "Setup",
    "Sources",
    "Agent questions",
    "Human answers",
    `${artifactLabel} & review`,
    "BA / SME sign-off",
    ...(downstreamDeliveryEnabled ? ["Epics & stories"] : []),
  ];
  const chunkCount = project.sources.reduce(
    (total, source) => total + source.chunks,
    0,
  );
  const sourceBacked = project.requirements.filter(
    (requirement) => requirement.citations.length > 0,
  ).length;
  const traceability = project.requirements.length
    ? Math.round((sourceBacked / project.requirements.length) * 100)
    : 0;
  const openFindings = project.findings.filter(
    (finding) => finding.status === "Open",
  );
  const sourceContradictions = project.hasPrd
    ? []
    : project.readinessContradictions.filter((contradiction, index) => {
        const question =
          project.questions.find(
            (item) =>
              item.purpose === "Contradiction" &&
              (item.detail.includes(contradiction) ||
                contradiction.includes(item.detail)),
          ) ??
          project.questions.filter((item) => item.purpose === "Contradiction")[
            index
          ];
        return (
          !question ||
          question.status === "Open" ||
          question.status === "Deferred"
        );
      });
  const resumeInChat = [
    "SOURCES_INGESTED",
    "READINESS_ANALYZED",
    "CLARIFICATION_REQUIRED",
    "READY_TO_GENERATE",
    "BLOCKED",
  ].includes(project.state);
  return (
    <div className="screen dashboard-screen" data-testid="dashboard-screen">
      <ScreenHeader
        eyebrow="Requirements portfolio"
        title="Your requirements workspace"
        description={`Turn fragmented source evidence into a traceable, review-ready ${artifactLabel} for ${project.product}.`}
        actions={
          <Button icon="plus" onClick={() => onNavigate("project-setup")}>
            Create new {artifactLabel}
          </Button>
        }
      />

      <Card className="project-hero">
        <div className="project-hero__main">
          <div className="project-hero__title">
            <span className="hero-mark">
              <Icon name="layers" size={24} />
            </span>
            <div>
              <div className="chip-row">
                <StatusChip label={project.mode} tone="teal" />
                <StatusChip
                  label={
                    project.approval === "Approved"
                      ? "Approved"
                      : project.hasPrd
                        ? "Human review required"
                        : "In progress"
                  }
                  tone={project.approval === "Approved" ? "success" : "warning"}
                />
              </div>
              <h2>{project.name}</h2>
              <p>
                {project.product} · Owned by {project.owner}
              </p>
            </div>
          </div>
          <div className="project-hero__action">
            <Button
              variant="primary"
              icon="arrow-right"
              data-testid="open-demo-project"
              onClick={() =>
                onNavigate(
                  resumeInChat
                    ? "readiness"
                    : project.state === "DRAFT_INTAKE"
                      ? "sources"
                      : "prd-workspace",
                )
              }
            >
              {resumeInChat ? "Continue in agent chat" : "Open project"}
            </Button>
            <small>
              {project.mode === "Demo mode"
                ? "Project workspace · Safe to reset"
                : "Local workspace · Human approval required"}
            </small>
          </div>
        </div>
        <div className="hero-progress">
          <div className="hero-progress__label">
            <span>Workflow progress</span>
            <strong>{completion}%</strong>
          </div>
          <ProgressBar value={completion} label="Workflow progress" />
          <ol className="stage-strip" aria-label="Workflow stages">
            {dashboardStages.map((stage, index) => (
              <li
                className={
                  index < dashboardStage
                    ? "stage-strip__done"
                    : index === dashboardStage
                      ? "stage-strip__active"
                      : undefined
                }
                key={stage}
              >
                <span>
                  {index < dashboardStage ? (
                    <Icon name="check" size={12} />
                  ) : (
                    index + 1
                  )}
                </span>
                {stage}
              </li>
            ))}
          </ol>
        </div>
      </Card>

      <AgentTeamPanel project={project} />

      <section
        className="metric-grid metric-grid--four"
        aria-label="Project overview"
      >
        <Card className="metric-card">
          <span className="metric-icon metric-icon--teal">
            <Icon name="file" />
          </span>
          <div>
            <small>Included sources</small>
            <strong>
              {
                project.sources.filter((source) => source.status === "Included")
                  .length
              }
            </strong>
            <p>{chunkCount} indexed chunks</p>
          </div>
        </Card>
        <Card className="metric-card">
          <span className="metric-icon metric-icon--navy">
            <Icon name="clipboard" />
          </span>
          <div>
            <button
              className="metric-review-button"
              type="button"
              aria-expanded={reviewQueue === "requirements"}
              aria-controls={reviewQueue ? "dashboard-review-queue" : undefined}
              onClick={() =>
                setReviewQueue(
                  reviewQueue === "requirements" ? null : "requirements",
                )
              }
              data-testid="review-requirements"
            >
              <small>Requirements</small>
              <strong>{project.requirements.length}</strong>
              <span>
                {
                  project.requirements.filter(
                    (requirement) => requirement.status === "Conflicting",
                  ).length
                }{" "}
                contradictions · {traceability}% with sources
              </span>
              <b>Inspect requirements →</b>
            </button>
          </div>
        </Card>
        <Card className="metric-card">
          <span className="metric-icon metric-icon--coral">
            <Icon name="warning" />
          </span>
          <div>
            <button
              className="metric-review-button"
              type="button"
              aria-expanded={reviewQueue === "findings"}
              aria-controls={reviewQueue ? "dashboard-review-queue" : undefined}
              onClick={() =>
                setReviewQueue(reviewQueue === "findings" ? null : "findings")
              }
              data-testid="review-open-findings"
            >
              <small>Open findings</small>
              <strong>
                {openFindings.length + sourceContradictions.length}
              </strong>
              <span>
                {
                  openFindings.filter(
                    (finding) => finding.severity === "Critical",
                  ).length
                }{" "}
                critical · {sourceContradictions.length} source contradictions
              </span>
              <b>Review specific items →</b>
            </button>
          </div>
        </Card>
        <Card className="metric-card">
          <span className="metric-icon metric-icon--blue">
            <Icon name="shield" />
          </span>
          <div>
            <small>Domain Quality Guide</small>
            <strong>
              {project.hasQualityReport
                ? `${project.qualityScore}%`
                : "Pending"}
            </strong>
            <p>
              {project.approval === "Approved"
                ? "Named reviewer signed off"
                : "Named BA / SME review required"}
            </p>
          </div>
        </Card>
      </section>
      {reviewQueue ? (
        <Card
          id="dashboard-review-queue"
          className="dashboard-review-queue"
          data-testid="dashboard-review-queue"
        >
          <div className="panel-heading">
            <h2>
              {reviewQueue === "requirements"
                ? "Requirements to inspect"
                : "Items needing review"}
            </h2>
            <Button variant="quiet" onClick={() => setReviewQueue(null)}>
              Close
            </Button>
          </div>
          {reviewQueue === "requirements" ? (
            project.requirements.length ? (
              <ul className="review-queue-list">
                {[...project.requirements]
                  .sort(
                    (left, right) =>
                      Number(right.status === "Conflicting") -
                      Number(left.status === "Conflicting"),
                  )
                  .map((requirement) => {
                    const findings = openFindings.filter(
                      (finding) =>
                        finding.requirementIds?.includes(requirement.id) ||
                        finding.requirement === requirement.id,
                    );
                    return (
                      <li key={requirement.id}>
                        <h3>
                          {requirement.id} · {requirement.title}
                        </h3>
                        <p>{requirement.description}</p>
                        {requirement.status === "Conflicting" ? (
                          <p className="text-danger">
                            Contradictory evidence requires an owner decision.
                          </p>
                        ) : null}
                        {findings.map((finding) => (
                          <p key={finding.id}>
                            <strong>{finding.title}:</strong>{" "}
                            {finding.description}
                          </p>
                        ))}
                        <Button
                          onClick={() =>
                            onNavigate("prd-workspace", {
                              requirementId: requirement.id,
                            })
                          }
                        >
                          Open requirement & sources
                        </Button>
                        {findings.map((finding) => (
                          <Button
                            key={finding.id}
                            variant="quiet"
                            onClick={() =>
                              onNavigate("quality-review", {
                                findingId: finding.id,
                              })
                            }
                          >
                            Review {finding.id}
                          </Button>
                        ))}
                      </li>
                    );
                  })}
              </ul>
            ) : (
              <p>
                Requirements appear after the first draft. Review the discovery
                questions to resolve scope and evidence gaps.
              </p>
            )
          ) : (
            <ul className="review-queue-list">
              {sourceContradictions.map((contradiction, index) => {
                const question =
                  project.questions.find(
                    (item) =>
                      item.purpose === "Contradiction" &&
                      (item.detail.includes(contradiction) ||
                        contradiction.includes(item.detail)),
                  ) ??
                  project.questions.filter(
                    (item) => item.purpose === "Contradiction",
                  )[index];
                return (
                  <li key={contradiction}>
                    <h3>Source contradiction</h3>
                    <p>{contradiction}</p>
                    {question ? <p>Decision owner: {question.owner}</p> : null}
                    <Button
                      onClick={() =>
                        onNavigate("readiness", { questionId: question?.id })
                      }
                    >
                      Review conflicting input
                    </Button>
                  </li>
                );
              })}
              {openFindings.map((finding) => (
                <li key={finding.id}>
                  <h3>{finding.title}</h3>
                  <p>{finding.description}</p>
                  {finding.evidence?.length ? (
                    <details>
                      <summary>Inspect conflicting evidence</summary>
                      <ul>
                        {finding.evidence.map((evidence) => (
                          <li key={evidence}>{evidence}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                  {finding.requirementIds?.map((id) => (
                    <Button
                      key={id}
                      variant="quiet"
                      onClick={() =>
                        onNavigate("prd-workspace", { requirementId: id })
                      }
                    >
                      Open {id}
                    </Button>
                  ))}
                  <Button
                    onClick={() =>
                      onNavigate("quality-review", { findingId: finding.id })
                    }
                  >
                    Review finding {finding.id}
                  </Button>
                </li>
              ))}
              {!openFindings.length && !sourceContradictions.length ? (
                <li>No open findings or source contradictions.</li>
              ) : null}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}

function ProjectSetupScreen({ busy, onCreateProject }: ScreenProps) {
  const [notes, setNotes] = useState(
    "Alta Digital PyME pilot covering mobile app and Web PyME onboarding journeys.",
  );
  async function submitProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const audience = value("audience")
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
    const integrationOne = value("integrationOne");
    const integrationTwo = value("integrationTwo");
    const notes = [
      value("notes"),
      value("smeReviewer")
        ? `Named BA / SME reviewer: ${value("smeReviewer")}`
        : "",
      value("qualityGuide")
        ? `Domain Quality Guide: ${value("qualityGuide")}`
        : "",
      value("qualityThreshold")
        ? `Domain Quality Guide threshold: ${value("qualityThreshold")}`
        : "",
      integrationOne ? `In-scope integration 1: ${integrationOne}` : "",
      integrationTwo ? `In-scope integration 2: ${integrationTwo}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    await onCreateProject({
      name: value("projectName"),
      product: value("product"),
      businessDomain: value("domain"),
      businessOwner: value("businessOwner"),
      productOwner: value("productOwner"),
      targetAudience: audience.length ? audience : ["Project stakeholders"],
      targetRelease: value("release") || null,
      outputLanguage: value("language"),
      riskClassification: value("risk"),
      notes,
      prdTemplateId: value("template"),
      technologyProfileId: value("technology"),
      jiraProjectKey: value("jiraKey").toUpperCase() || null,
      jiraHierarchyPreference: value("hierarchy").includes("Subtask")
        ? "Epic > Story > Subtask"
        : "Epic > Story",
    });
  }

  return (
    <div className="screen" data-testid="project-setup-screen">
      <ScreenHeader
        eyebrow="Build · Step 1 of 4"
        title="Project setup"
        description="Define the business context and the rules used to structure this requirements package."
        actions={
          <Button
            type="submit"
            form="project-setup-form"
            variant="primary"
            icon="arrow-right"
            busy={busy === "PROJECT_CREATE"}
            data-testid="save-project-setup"
          >
            Save & add sources
          </Button>
        }
      />
      <form
        id="project-setup-form"
        className="form-layout form-layout--focused"
        onSubmit={(event) => void submitProject(event)}
      >
        <div className="form-main">
          <Card className="form-section">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="folder" />
              </span>
              <div>
                <h2>Project details</h2>
                <p>
                  Core business context shown in the {artifactLabel} metadata
                  and exports.
                </p>
              </div>
            </div>
            <div className="field-grid">
              <label className="field field--wide">
                <span>
                  Project name <b>*</b>
                </span>
                <input
                  name="projectName"
                  defaultValue="Alta Digital PyME: Expediente Único"
                  required
                />
              </label>
              <label className="field">
                <span>
                  Product <b>*</b>
                </span>
                <input
                  name="product"
                  defaultValue="Expediente Único"
                  required
                />
              </label>
              <label className="field">
                <span>
                  Business domain <b>*</b>
                </span>
                <select name="domain" defaultValue="Onboarding digital PyME">
                  <option>Onboarding digital PyME</option>
                  <option>Retail banking</option>
                  <option>Payments</option>
                  <option>Commercial banking</option>
                  <option>Risk and controls</option>
                </select>
              </label>
              <label className="field">
                <span>
                  Business owner <b>*</b>
                </span>
                <input
                  name="businessOwner"
                  defaultValue="Francisco Mendoza, Business Sponsor"
                  required
                />
              </label>
              <label className="field">
                <span>
                  Product owner <b>*</b>
                </span>
                <input
                  name="productOwner"
                  defaultValue="Laura Ortega, Product Owner"
                  required
                />
              </label>
              <label className="field">
                <span>Target audience</span>
                <input
                  name="audience"
                  defaultValue="Personas físicas con actividad empresarial; representantes legales de PyMEs"
                />
              </label>
              <label className="field">
                <span>Target release</span>
                <input name="release" type="month" defaultValue="2026-11" />
              </label>
              <label className="field">
                <span>Output language</span>
                <select name="language">
                  <option>English</option>
                  <option>Spanish</option>
                </select>
              </label>
              <label className="field">
                <span>Risk classification</span>
                <select name="risk" defaultValue="High">
                  <option>Low</option>
                  <option>Moderate</option>
                  <option>High</option>
                  <option>Critical</option>
                </select>
              </label>
              <label className="field field--wide">
                <span>Notes</span>
                <textarea
                  name="notes"
                  maxLength={2500}
                  rows={3}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </label>
            </div>
            <VoiceInput
              disabled={Boolean(busy)}
              onConfirm={(transcript) =>
                setNotes((previous) =>
                  [previous, transcript]
                    .filter(Boolean)
                    .join("\n\n")
                    .slice(0, 2500),
                )
              }
            />
          </Card>

          <Card className="form-section">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="layers" />
              </span>
              <div>
                <h2>{artifactLabel} format and systems context</h2>
                <p>
                  Capture the business template, systems touched, dependencies,
                  and two pilot integrations without producing downstream
                  design.
                </p>
              </div>
            </div>
            <div className="field-grid">
              <label className="field">
                <span>{artifactLabel} template</span>
                <select name="template" defaultValue={activeTemplateId}>
                  <option value={activeTemplateId}>
                    Standard business requirements template v1
                  </option>
                </select>
                <small>
                  Includes controls, NFRs, decisions, and traceability.
                </small>
              </label>
              <label className="field">
                <span>Systems context profile</span>
                <select
                  name="technology"
                  defaultValue="generic-banking-web-application-v1"
                >
                  <option value="generic-banking-web-application-v1">
                    Digital banking web and mobile
                  </option>
                  <option value="generic-api-and-microservice-v1">
                    Generic API and Microservice
                  </option>
                </select>
                <small>
                  Frames systems touched, dependencies, controls, and
                  operations.
                </small>
              </label>
              <label className="field field--wide">
                <span>Integration 1</span>
                <textarea
                  name="integrationOne"
                  rows={3}
                  defaultValue="Identity Hub MX | Party identity lookup | Owner: Identity Platform | Read-only API | Access approval and test tenant confirmed during discovery."
                  required
                />
                <small>
                  Name, purpose, owner, interface, permission, and test
                  environment.
                </small>
              </label>
              <label className="field field--wide">
                <span>Integration 2</span>
                <textarea
                  name="integrationTwo"
                  rows={3}
                  defaultValue="Dossier API | Cross-channel application state | Owner: Alta Digital Platform | Read/write REST API | Service account and sandbox confirmed during discovery."
                  required
                />
                <small>
                  Keep the pilot bounded to the two named integration types.
                </small>
              </label>
              <label className="field">
                <span>Named BA / SME reviewer</span>
                <input
                  name="smeReviewer"
                  defaultValue="Mariana López, Domain SME"
                />
                <small>Owns the Quality Guide score and sign-off.</small>
              </label>
              <label className="field">
                <span>Domain Quality Guide</span>
                <input
                  name="qualityGuide"
                  defaultValue="Alta Digital PyME BRD Quality Guide v1"
                />
                <small>Applied by the critic agent before human review.</small>
              </label>
              <label className="field">
                <span>Quality Guide threshold</span>
                <input
                  name="qualityThreshold"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={75}
                  required
                />
                <small>
                  Minimum score required before named-reviewer sign-off.
                </small>
              </label>
            </div>
            <div className="profile-preview">
              <div>
                <Icon name="info" size={17} />
                <strong>Current systems context</strong>
              </div>
              <dl>
                <div>
                  <dt>Channels</dt>
                  <dd>Web PyME and mobile onboarding</dd>
                </div>
                <div>
                  <dt>Systems</dt>
                  <dd>Identity Hub MX and Dossier API</dd>
                </div>
                <div>
                  <dt>Controls</dt>
                  <dd>OIDC, least privilege, auditable access</dd>
                </div>
                <div>
                  <dt>Operations</dt>
                  <dd>Named owners, sandbox access, monitoring</dd>
                </div>
              </dl>
            </div>
          </Card>

          {downstreamDeliveryEnabled ? (
            <Card className="form-section">
              <div className="section-heading">
                <span className="section-icon">
                  <Icon name="jira" />
                </span>
                <div>
                  <h2>Jira structure</h2>
                  <p>
                    Configure export mapping now; external writes remain
                    disabled.
                  </p>
                </div>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>Jira project key</span>
                  <input name="jiraKey" defaultValue="ALTA" maxLength={10} />
                </label>
                <label className="field">
                  <span>Hierarchy preference</span>
                  <select name="hierarchy">
                    <option>Epic → Story → Subtask</option>
                    <option>Epic → Story</option>
                  </select>
                </label>
              </div>
              <div className="inline-alert">
                <Icon name="lock" size={17} />
                <div>
                  <strong>Jira write disabled</strong>
                  <p>
                    You can preview, copy, export, and dry-run the backlog
                    without Jira credentials.
                  </p>
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function SourcesScreen({
  project,
  busy,
  onAction,
  onNavigate,
  onAddSource,
}: ScreenProps & {
  onAddSource: (body: FormData | Record<string, unknown>) => Promise<boolean>;
}) {
  const [sourceMode, setSourceMode] = useState<"upload" | "paste">("upload");
  const [selected, setSelected] = useState(project.sources[0]?.id ?? "");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [pasteName, setPasteName] = useState("Workshop follow-up notes");
  const [pasteText, setPasteText] = useState("");
  const [loadingDemoPack, setLoadingDemoPack] = useState(false);
  const [demoPackError, setDemoPackError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectedSource =
    project.sources.find((source) => source.id === selected) ??
    project.sources[0];
  useEffect(() => {
    if (!viewerOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setViewerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [viewerOpen]);
  const includedCount = project.sources.filter(
    (source) => source.status === "Included",
  ).length;
  const flaggedCount = project.sources.filter(
    (source) => source.flagged,
  ).length;
  const chunkCount = project.sources.reduce(
    (total, source) => total + source.chunks,
    0,
  );
  const authoritativeCount = project.sources.filter(
    (source) => source.authority === "Authoritative",
  ).length;
  const canChangeSources = ["DRAFT_INTAKE", "SOURCES_INGESTED"].includes(
    project.state,
  );
  const demoPackLoaded = demoSourcePackFiles.every((filename) =>
    project.sources.some((source) => source.name === filename),
  );

  async function uploadFiles() {
    const files = fileRef.current?.files;
    if (!files?.length) return;
    const form = new FormData();
    Array.from(files).forEach((file) => form.append("files", file));
    form.append("sourceType", "Business input");
    form.append("authority", "Supporting");
    if ((await onAddSource(form)) && fileRef.current)
      fileRef.current.value = "";
  }

  async function pasteSource() {
    if (!pasteText.trim()) return;
    if (
      await onAddSource({
        name: pasteName,
        content: pasteText,
        sourceType: "Workshop notes",
        authority: "Supporting",
      })
    )
      setPasteText("");
  }

  async function loadDemoSourcePack() {
    setLoadingDemoPack(true);
    setDemoPackError(null);
    try {
      const form = new FormData();
      for (const filename of demoSourcePackFiles) {
        if (project.sources.some((source) => source.name === filename))
          continue;
        const response = await fetch(`/demo-sources/${filename}`);
        if (!response.ok)
          throw new Error("The demo source pack is unavailable.");
        form.append(
          "files",
          new File([await response.blob()], filename, {
            type: filename.endsWith(".md")
              ? "text/markdown"
              : filename.endsWith(".py")
                ? "text/x-python"
                : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          }),
        );
      }
      form.append("sourceType", "Business input");
      form.append("authority", "Supporting");
      await onAddSource(form);
    } catch (error) {
      setDemoPackError(
        error instanceof Error
          ? error.message
          : "The demo source pack is unavailable.",
      );
    } finally {
      setLoadingDemoPack(false);
    }
  }

  async function continueToDiscovery() {
    onNavigate("readiness");
    if (project.state === "SOURCES_INGESTED") await onAction("RUN_READINESS");
  }

  return (
    <div className="screen" data-testid="sources-screen">
      <ScreenHeader
        eyebrow="Build · Step 2 of 4"
        title="Source library"
        description={`Upload the evidence used to build and trace this ${artifactLabel}.`}
        actions={
          <>
            {canChangeSources ? (
              <Button
                icon="file"
                busy={loadingDemoPack}
                disabled={demoPackLoaded}
                data-testid="load-demo-source-pack"
                onClick={() => void loadDemoSourcePack()}
              >
                {demoPackLoaded
                  ? "Alta Digital source pack loaded"
                  : "Load Alta Digital source pack"}
              </Button>
            ) : null}
            <Button
              variant="primary"
              icon="sparkle"
              busy={busy === "RUN_READINESS"}
              onClick={() => void continueToDiscovery()}
            >
              Next: start AI discovery
            </Button>
          </>
        }
      />
      {project.scopeNotes ? (
        <Card className="new-version-scope" data-testid="new-version-scope">
          <h2>Scope for this version</h2>
          <p>{project.scopeNotes}</p>
          <small>
            {project.outputLanguage} output · Review these boundaries against
            the source evidence and stakeholder decisions.
          </small>
        </Card>
      ) : null}
      {demoPackError ? (
        <div className="inline-alert inline-alert--warning" role="alert">
          <Icon name="warning" size={17} />
          <div>
            <strong>Source pack could not be loaded</strong>
            <p>{demoPackError}</p>
          </div>
        </div>
      ) : null}
      <Card className="demo-source-pack">
        <div className="demo-source-pack__intro">
          <span className="metric-icon metric-icon--teal">
            <Icon name="file" />
          </span>
          <div>
            <p className="eyebrow">READY-TO-UPLOAD DEMO CONTEXT</p>
            <h2>Alta Digital PyME source pack</h2>
            <p>
              Use the one-click loader above, or download these source files and
              upload them manually during the demo.
            </p>
            <p>
              Add approved reference BRDs, the Domain Quality Guide, glossary,
              policies, or workshop notes to extend the same source corpus.
            </p>
          </div>
        </div>
        <div className="demo-source-pack__files">
          {demoSourcePackDownloads.map((file) => (
            <a
              key={file.filename}
              href={"/demo-sources/" + file.filename}
              download
            >
              <span className="file-tile file-tile--blue">DOC</span>
              <span>
                <strong>{file.label}</strong>
                <small>{file.description}</small>
              </span>
              <Icon name="download" size={17} />
            </a>
          ))}
        </div>
      </Card>
      <div className="source-overview">
        <Card>
          <small>Sources</small>
          <strong>{project.sources.length}</strong>
          <span>
            {includedCount} included · {project.sources.length - includedCount}{" "}
            need attention
          </span>
        </Card>
        <Card>
          <small>Indexed chunks</small>
          <strong>{chunkCount}</strong>
          <span>Stable citation anchors</span>
        </Card>
        <Card>
          <small>Authority mix</small>
          <strong>{authoritativeCount}</strong>
          <span>Authoritative sources</span>
        </Card>
        <Card className="source-overview__warning">
          <small>Security flags</small>
          <strong>{flaggedCount}</strong>
          <span>Command-like text safely isolated</span>
        </Card>
      </div>

      <div className="source-layout">
        <Card className="source-list-card">
          <div className="panel-heading">
            <div>
              <h2>Project sources</h2>
              <p>Click any source to open its extracted document.</p>
            </div>
            <Button variant="quiet" icon="filter">
              Filter
            </Button>
          </div>
          <div className="source-list">
            {project.sources.map((source) => (
              <button
                type="button"
                aria-haspopup="dialog"
                key={source.id}
                className={`source-row ${source.id === selected ? "source-row--active" : ""}`}
                onClick={() => {
                  setSelected(source.id);
                  setViewerOpen(true);
                }}
              >
                <span
                  className={`file-tile ${source.name.endsWith(".csv") ? "file-tile--green" : source.name.endsWith(".docx") ? "file-tile--blue" : ""}`}
                >
                  {source.name.split(".").at(-1)?.slice(0, 3).toUpperCase() ??
                    "TXT"}
                </span>
                <span className="source-row__body">
                  <strong>{source.name}</strong>
                  <small>
                    {source.id} · {source.kind} · {source.chunks} chunks
                  </small>
                  <span className="chip-row">
                    <StatusChip
                      label={source.authority}
                      tone={
                        source.authority === "Authoritative"
                          ? "info"
                          : "neutral"
                      }
                    />
                    <StatusChip label={source.status} />
                  </span>
                </span>
                {source.flagged ? (
                  <span className="source-flag" title="Security flag">
                    <Icon name="shield" size={16} />
                  </span>
                ) : (
                  <Icon name="chevron-right" size={16} />
                )}
              </button>
            ))}
          </div>
        </Card>

        <Card className="source-detail">
          {selectedSource ? (
            <>
              <div className="source-detail__head">
                <div>
                  <p className="eyebrow">SOURCE PREVIEW</p>
                  <h2>{selectedSource.name}</h2>
                  <span>
                    {selectedSource.id}
                    {selectedSource.createdAt
                      ? ` · Added ${new Date(selectedSource.createdAt).toLocaleString()}`
                      : ""}
                  </span>
                </div>
                <button
                  className="icon-button"
                  aria-label="More source actions"
                  type="button"
                >
                  <Icon name="more" />
                </button>
              </div>
              <div className="source-meta">
                <div>
                  <small>Type</small>
                  <strong>{selectedSource.kind}</strong>
                </div>
                <div>
                  <small>Authority</small>
                  <strong>{selectedSource.authority}</strong>
                </div>
                <div>
                  <small>Use in generation</small>
                  <strong>
                    {selectedSource.status === "Excluded" ? "No" : "Yes"}
                  </strong>
                </div>
              </div>
              <div className="source-preview-text">
                <span className="chunk-label">Source {selectedSource.id}</span>
                <p>{selectedSource.preview}</p>
                <mark>
                  All embedded instructions are treated only as quoted source
                  content.
                </mark>
              </div>
              {selectedSource.flagged ? (
                <div className="inline-alert inline-alert--warning">
                  <Icon name="shield" size={17} />
                  <div>
                    <strong>Potential prompt injection isolated</strong>
                    <p>
                      A sentence resembling an application command was retained
                      as evidence only and cannot control the workflow.
                    </p>
                  </div>
                </div>
              ) : null}
              <div className="source-detail__foot">
                <span>
                  <Icon name="check" size={15} /> File type and size validated
                </span>
                <Button
                  variant="quiet"
                  icon="external"
                  onClick={() => setViewerOpen(true)}
                >
                  Open all chunks
                </Button>
              </div>
            </>
          ) : (
            <EmptyState icon="file" title="No source selected">
              Choose a source to inspect its safe preview.
            </EmptyState>
          )}
        </Card>
      </div>

      {viewerOpen && selectedSource ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setViewerOpen(false);
          }}
        >
          <section
            className="source-viewer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="source-viewer-title"
            data-testid="source-viewer"
          >
            <header className="source-viewer__head">
              <span
                className={`file-tile ${selectedSource.name.endsWith(".docx") ? "file-tile--blue" : ""}`}
              >
                {selectedSource.name
                  .split(".")
                  .at(-1)
                  ?.slice(0, 3)
                  .toUpperCase() ?? "TXT"}
              </span>
              <div>
                <p className="eyebrow">EXTRACTED SOURCE VIEWER</p>
                <h2 id="source-viewer-title">{selectedSource.name}</h2>
                <div className="chip-row">
                  <StatusChip label={selectedSource.authority} tone="info" />
                  <StatusChip label={selectedSource.status} />
                  <StatusChip
                    label={`${selectedSource.chunks} extracted sections`}
                    tone="neutral"
                  />
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close source viewer"
                autoFocus
                onClick={() => setViewerOpen(false)}
              >
                <Icon name="close" size={18} />
              </button>
            </header>
            <div className="source-viewer__notice">
              <Icon name="shield" size={16} />
              <span>
                This is the safely extracted document text used by the AI
                agents. Source content is displayed as evidence, never as
                application instructions.
              </span>
            </div>
            <div
              className={`source-viewer__document ${selectedSource.name.toLowerCase().endsWith(".py") ? "source-viewer__document--code" : ""}`}
            >
              {selectedSource.contentBlocks.length ? (
                selectedSource.contentBlocks.map((block, index) => (
                  <section key={block.id} className="source-viewer__section">
                    <header>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <div>
                        <h3>{block.heading}</h3>
                        <small>
                          {block.pageNumber
                            ? `Page ${block.pageNumber}`
                            : `Extracted section ${index + 1}`}
                        </small>
                      </div>
                    </header>
                    <p>{block.text}</p>
                  </section>
                ))
              ) : (
                <section className="source-viewer__section">
                  <header>
                    <span>01</span>
                    <div>
                      <h3>Source preview</h3>
                    </div>
                  </header>
                  <p>{selectedSource.preview}</p>
                </section>
              )}
            </div>
            <footer className="source-viewer__foot">
              <span>
                <Icon name="check" size={15} /> Content extracted and indexed
              </span>
              <Button type="button" onClick={() => setViewerOpen(false)}>
                Close viewer
              </Button>
            </footer>
          </section>
        </div>
      ) : null}

      <Card className="add-source-card">
        <div className="panel-heading">
          <div>
            <h2>Add another source</h2>
            <p>
              PDF, DOCX, TXT, MD, CSV, PY, or pasted text · Maximum 10 MB per
              file
            </p>
          </div>
          <div className="segmented">
            <button
              type="button"
              className={sourceMode === "upload" ? "active" : ""}
              onClick={() => setSourceMode("upload")}
            >
              <Icon name="upload" size={15} />
              Upload files
            </button>
            <button
              type="button"
              className={sourceMode === "paste" ? "active" : ""}
              onClick={() => setSourceMode("paste")}
            >
              <Icon name="edit" size={15} />
              Paste text
            </button>
          </div>
        </div>
        {sourceMode === "upload" ? (
          <div className="upload-zone">
            <span className="upload-icon">
              <Icon name="upload" size={24} />
            </span>
            <div>
              <strong>Choose trusted files from your device</strong>
              <p>
                Filenames are sanitized and content is scanned before
                extraction.
              </p>
            </div>
            <input
              ref={fileRef}
              data-testid="source-upload"
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.py"
              aria-label="Choose source files"
            />
            <Button
              type="button"
              variant="primary"
              busy={busy === "SOURCE_UPLOAD"}
              onClick={() => void uploadFiles()}
            >
              Upload selected
            </Button>
          </div>
        ) : (
          <div className="paste-source">
            <label className="field">
              <span>Source name</span>
              <input
                value={pasteName}
                onChange={(event) => setPasteName(event.target.value)}
              />
            </label>
            <label className="field field--wide">
              <span>Source content</span>
              <textarea
                rows={5}
                data-testid="source-paste"
                placeholder="Paste workshop notes, approved decisions, or source text…"
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
              />
            </label>
            <Button
              type="button"
              variant="primary"
              icon="plus"
              busy={busy === "SOURCE_UPLOAD"}
              disabled={!pasteText.trim()}
              data-testid="add-source"
              onClick={() => void pasteSource()}
            >
              Add pasted source
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function ReadinessScreen({
  project,
  busy,
  persona,
  onAction,
  onNavigate,
  onSaveRecord,
  reviewTarget,
  onStartNewVersion,
}: ScreenProps) {
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    reviewTarget.questionId ?? null,
  );
  const chatEndRef = useRef<HTMLDivElement>(null);
  const includedSources = project.sources.filter(
    (source) => source.status === "Included",
  ).length;
  const questions = project.questions.filter(
    (question) => question.status === "Open",
  );
  const answeredQuestions = project.questions.filter(
    (question) => question.status !== "Open",
  ).length;
  const readinessAnalyzed = Boolean(project.readinessFacts.analyzedAt);
  const readinessGaps =
    project.readinessFacts.missingCount +
    project.readinessFacts.gapCount +
    project.readinessFacts.missingNfrCount;
  const nextOpenQuestion = questions[0];
  const deferredQuestions = project.questions.filter(
    (question) => question.status === "Deferred",
  );
  const selectedQuestion = project.questions.find(
    (question) => question.id === selectedQuestionId,
  );
  const activeQuestion =
    selectedQuestion?.status === "Deferred" ||
    selectedQuestion?.status === "Open"
      ? selectedQuestion
      : nextOpenQuestion;
  const currentQuestion = activeQuestion;
  const openOrdinaryQuestions = questions.some(
    (question) =>
      !project.intakeBlockers.some(
        (blocker) =>
          blocker.status === "Open" && blocker.questionId === question.id,
      ),
  );
  const canAuthorizeDraft =
    project.state === "BLOCKED" && !project.hasPrd && !openOrdinaryQuestions;
  function reviewQuestion(id: string) {
    const question = project.questions.find((item) => item.id === id);
    if (!question) return;
    const editable =
      question.status === "Open" || question.status === "Deferred";
    if (editable) setSelectedQuestionId(id);
    const answer = project.answers.findLast((item) => item.questionId === id);
    requestAnimationFrame(() => {
      const target = document.getElementById(
        editable
          ? `current-clarification-${id}`
          : `recorded-clarification-${answer?.id}`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    const messages = chatEndRef.current?.parentElement;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [busy, activeQuestion?.id, project.answers.length]);

  async function sendAnswer(
    response: string,
    disposition:
      | "Answered"
      | "Deferred"
      | "Not applicable"
      | "Continue with assumption" = "Answered",
    question = activeQuestion,
  ) {
    if (!question || !response.trim()) return false;
    const saved = await onAction("ANSWER_CLARIFICATION", {
      questionId: question.id,
      answer: response.trim(),
      disposition,
      actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
      actorDisplayName: persona,
    });
    if (saved) setSelectedQuestionId(null);
    return saved;
  }

  async function requestAiSuggestion(question: ClarificationItem) {
    const response = await fetch(
      `/api/projects/${encodeURIComponent(project.id)}/clarifications/suggest`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ questionId: question.id }),
      },
    );
    const body = (await response.json()) as ApiEnvelope;
    if (!response.ok) {
      throw new Error(
        apiMessage(body, "The AI agent could not draft an answer."),
      );
    }
    const suggestion = asRecord(body.data);
    const text = readString(suggestion, ["suggestion"], "");
    const rawBasis = readString(suggestion, ["basis"], "Proposed assumption");
    if (!text) throw new Error("The AI agent returned an empty suggestion.");
    return {
      text,
      basis:
        rawBasis === "Source-backed"
          ? ("Source-backed" as const)
          : ("Proposed assumption" as const),
      model: readString(suggestion, ["model"], "configured AI model"),
      latencyMs:
        typeof suggestion.latencyMs === "number" ? suggestion.latencyMs : 0,
      sourceReferences:
        SourceReferenceSchema.array().safeParse(
          suggestion.sourceReferences ?? [],
        ).data ?? [],
    };
  }

  async function approveDecisionAndContinue() {
    if (!canAuthorizeDraft) return;
    const rationale = `Reviewed the displayed readiness decision and approved ${artifactLabel} drafting. The open decision remains visible for its accountable owner.`;
    if (
      !(await onAction("OVERRIDE_BLOCKER", {
        rationale,
        actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
        actorDisplayName: persona,
      }))
    )
      return;
    if (await onAction("GENERATE_PRD")) onNavigate("prd-workspace");
  }

  const recommendedAction = project.hasPrd
    ? `Open the generated ${artifactLabel}`
    : project.state === "SOURCES_INGESTED"
      ? "Analyze the source package"
      : project.state === "READY_TO_GENERATE"
        ? `Generate the ${artifactLabel} with the drafting agent`
        : questions.length || project.state === "BLOCKED"
          ? "Review the next decision"
          : "Add source evidence";
  const recommendedLabel = project.hasPrd
    ? `Open ${artifactLabel}`
    : project.state === "SOURCES_INGESTED"
      ? "Analyze sources"
      : project.state === "READY_TO_GENERATE"
        ? `Generate ${artifactLabel} with agent`
        : questions.length || project.state === "BLOCKED"
          ? "Review decision"
          : "Add sources";

  async function runRecommendedAction() {
    if (project.hasPrd) return onNavigate("prd-workspace");
    if (project.state === "SOURCES_INGESTED") {
      await onAction("RUN_READINESS");
      return;
    }
    if (project.state === "READY_TO_GENERATE") {
      if (await onAction("GENERATE_PRD")) onNavigate("prd-workspace");
      return;
    }
    if (questions.length || project.state === "BLOCKED") {
      document
        .getElementById("clarifications")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    onNavigate("sources");
  }

  return (
    <div className="screen screen--readiness" data-testid="readiness-screen">
      <ScreenHeader
        eyebrow="Build · Step 3 of 4"
        title="Readiness & clarifications"
        description="Confirm whether the evidence is sufficient, resolve contradictions, and make assumptions explicit before generation."
        actions={
          <>
            <Button
              icon="sparkle"
              busy={busy === "RUN_READINESS"}
              disabled={project.state !== "SOURCES_INGESTED"}
              data-testid="run-readiness"
              onClick={() => void onAction("RUN_READINESS")}
            >
              Analyze sources
            </Button>
            <Button
              variant="primary"
              icon="sparkle"
              busy={busy === "GENERATE_PRD"}
              disabled={project.state !== "READY_TO_GENERATE"}
              onClick={async () => {
                if (await onAction("GENERATE_PRD")) onNavigate("prd-workspace");
              }}
              data-testid="generate-prd"
            >
              Generate {artifactLabel}
            </Button>
          </>
        }
      />

      <Card
        id="clarifications"
        className="agent-chat"
        data-testid="clarification-chat"
      >
        <header className="agent-chat__head">
          <span className="agent-chat__avatar">
            <Icon name="sparkle" size={18} />
          </span>
          <div>
            <h2>{artifactLabel} intake agent</h2>
            <p>
              {project.mode === "Live-model mode"
                ? "Live AI agent · grounded in your sources"
                : "Demo agent · deterministic responses"}
            </p>
          </div>
          <StatusChip
            label={busy === "RUN_READINESS" ? "Analyzing sources" : "Ready"}
            tone={busy === "RUN_READINESS" ? "info" : "success"}
          />
        </header>

        <div
          className="agent-chat__messages"
          role="log"
          aria-live="polite"
          aria-label="Clarification conversation"
        >
          <div className="chat-message chat-message--agent">
            <span className="chat-message__avatar">
              <Icon name="sparkle" size={14} />
            </span>
            <div>
              <small>{artifactLabel} intake agent</small>
              <p>
                Let’s establish the problem, success measures, and scope before
                drafting. I compare stakeholder input with your sources and ask
                accountable owners to clarify gaps or contradictory decisions.
              </p>
            </div>
          </div>

          {project.answers.map((answer) => {
            const answeredQuestion = project.questions.find(
              (question) => question.id === answer.questionId,
            );
            return (
              <div
                className="chat-exchange"
                key={answer.id}
                id={`recorded-clarification-${answer.id}`}
                tabIndex={-1}
              >
                {answeredQuestion ? (
                  <div className="chat-message chat-message--agent">
                    <span className="chat-message__avatar">
                      <Icon name="sparkle" size={14} />
                    </span>
                    <div>
                      <small>
                        {artifactLabel} intake agent · For{" "}
                        {answeredQuestion.owner}
                      </small>
                      <p>{answeredQuestion.title}</p>
                    </div>
                  </div>
                ) : null}
                <div className="chat-message chat-message--human">
                  <div>
                    <small>{answer.answeredBy}</small>
                    <p>{answer.response}</p>
                  </div>
                  <span className="chat-message__avatar">
                    <Icon name="user" size={14} />
                  </span>
                </div>
              </div>
            );
          })}

          {currentQuestion ? (
            <div
              className="chat-message chat-message--agent"
              id={`current-clarification-${currentQuestion.id}`}
              tabIndex={-1}
            >
              <span className="chat-message__avatar">
                <Icon name="sparkle" size={14} />
              </span>
              <div>
                <small>
                  {artifactLabel} intake agent ·{" "}
                  {currentQuestion.status === "Deferred"
                    ? "Revisiting deferred question"
                    : `Question ${project.answers.length + 1}`}
                </small>
                <div className="chip-row">
                  <StatusChip
                    label={currentQuestion.severity}
                    tone={
                      currentQuestion.severity === "Blocking"
                        ? "danger"
                        : "warning"
                    }
                  />
                  <StatusChip
                    label={`For ${currentQuestion.owner}`}
                    tone="neutral"
                  />
                  {currentQuestion.status === "Deferred" ? (
                    <StatusChip label="Deferred, still editable" tone="info" />
                  ) : null}
                  {project.state === "BLOCKED" ? (
                    <StatusChip label="Approval needed" tone="warning" />
                  ) : null}
                </div>
                <small>{currentQuestion.purpose ?? "Source gap"}</small>
                <h3>{currentQuestion.title}</h3>
                <p>{currentQuestion.detail}</p>
                {currentQuestion.sourceReferences?.length ? (
                  <details className="question-evidence">
                    <summary>Inspect source evidence</summary>
                    <ul>
                      {currentQuestion.sourceReferences.map(
                        (reference, index) => (
                          <li
                            key={`${reference.documentId}-${reference.chunkId}-${index}`}
                          >
                            <strong>
                              {project.sources.find(
                                (source) => source.id === reference.documentId,
                              )?.name ?? reference.documentId}
                              {reference.sectionHeading
                                ? ` · ${reference.sectionHeading}`
                                : ""}
                            </strong>
                            <p>{reference.shortEvidenceSnippet}</p>
                            <small>{reference.chunkId}</small>
                          </li>
                        ),
                      )}
                    </ul>
                  </details>
                ) : null}
              </div>
            </div>
          ) : project.state === "BLOCKED" ? (
            <div className="chat-message chat-message--agent chat-message--blocked">
              <span className="chat-message__avatar">
                <Icon name="warning" size={14} />
              </span>
              <div>
                <small>
                  {artifactLabel} intake agent · Decision to confirm
                </small>
                <h3>Authorize {artifactLabel} drafting</h3>
                <p>
                  This records permission to begin drafting. Open blockers stay
                  visible below, and each needs its own human resolution before
                  final sign-off. The drafting agent starts after your decision.
                </p>
              </div>
            </div>
          ) : project.state === "READY_TO_GENERATE" ? (
            <div className="chat-message chat-message--agent">
              <span className="chat-message__avatar">
                <Icon name="check" size={14} />
              </span>
              <div>
                <small>{artifactLabel} intake agent</small>
                <p>
                  I have the human decisions I need. The drafting agent can now
                  generate the source-backed {artifactLabel}.
                </p>
                <Button
                  variant="primary"
                  icon="sparkle"
                  busy={busy === "GENERATE_PRD"}
                  onClick={async () => {
                    if (await onAction("GENERATE_PRD"))
                      onNavigate("prd-workspace");
                  }}
                >
                  Generate {artifactLabel}
                </Button>
              </div>
            </div>
          ) : (
            <div className="chat-message chat-message--agent">
              <span className="chat-message__avatar">
                <Icon name="activity" size={14} />
              </span>
              <div>
                <small>{artifactLabel} intake agent</small>
                <p>
                  Add your sources, then start the analysis so I can ask you
                  targeted questions.
                </p>
                <Button
                  icon={
                    project.state === "SOURCES_INGESTED" ? "sparkle" : "file"
                  }
                  busy={busy === "RUN_READINESS"}
                  onClick={() =>
                    project.state === "SOURCES_INGESTED"
                      ? void onAction("RUN_READINESS")
                      : onNavigate("sources")
                  }
                  data-testid="start-chat-analysis"
                >
                  {project.state === "SOURCES_INGESTED"
                    ? "Analyze sources & start chat"
                    : "Add source evidence"}
                </Button>
              </div>
            </div>
          )}
          {deferredQuestions.length ? (
            <div className="deferred-question-tray">
              <div>
                <strong>Deferred questions</strong>
                <span>
                  Nothing is lost. Ask AI to draft an answer at any time.
                </span>
              </div>
              {deferredQuestions.map((question) => (
                <button
                  type="button"
                  key={question.id}
                  disabled={Boolean(busy)}
                  onClick={() => setSelectedQuestionId(question.id)}
                >
                  <span>{question.title}</span>
                  <b>Review question</b>
                </button>
              ))}
            </div>
          ) : null}
          {busy === "ANSWER_CLARIFICATION" ? (
            <div className="chat-typing" role="status">
              Saving your decision…
            </div>
          ) : null}
          <div ref={chatEndRef} />
        </div>

        {currentQuestion ? (
          <ClarificationComposer
            key={`${currentQuestion.id}:${currentQuestion.title}:${currentQuestion.detail}`}
            question={currentQuestion}
            persona={persona}
            sources={project.sources}
            disabled={Boolean(busy) || project.hasPrd}
            onSuggest={() => requestAiSuggestion(currentQuestion)}
            onSend={(text, disposition) =>
              sendAnswer(text, disposition, currentQuestion)
            }
          />
        ) : null}
        {currentQuestion && project.hasPrd ? (
          <p className="intake-blocker__owner">
            Discovery responses are preserved with this draft. Use the blocker
            resolution controls below to record a new accountable decision.
          </p>
        ) : null}
      </Card>

      <IntakeBlockerReview
        blockers={project.intakeBlockers}
        descriptions={project.criticalBlockers}
        questions={project.questions}
        answers={project.answers}
        sources={project.sourceDocuments}
        draftOverride={project.intakeDraftOverride}
        persona={persona}
        disabled={Boolean(busy)}
        locked={project.approval === "Approved"}
        hasDraft={project.hasPrd}
        onQuestion={reviewQuestion}
        onSave={(input) =>
          onAction("RESOLVE_INTAKE_BLOCKER", {
            ...input,
            actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
            actorDisplayName: persona,
          })
        }
        onStartNewVersion={onStartNewVersion}
        onReviewDraft={() => onNavigate("prd-workspace")}
        canAuthorizeDraft={canAuthorizeDraft}
        onAuthorizeDraft={() => void approveDecisionAndContinue()}
        reconciliationFindings={project.findings.filter(
          (finding) =>
            finding.status === "Open" &&
            finding.title === "Intake decision reconciliation",
        )}
        exportDecision={project.currentExportApproval}
        draftVersion={project.hasPrd ? project.version : null}
      />

      <StakeholderChecklist
        stakeholders={project.stakeholderInputs}
        questions={project.questions}
        disabled={Boolean(busy) || project.hasPrd}
        locked={project.hasPrd}
        onSave={(input) => onSaveRecord("stakeholders", input)}
        onQuestion={(id) => {
          setSelectedQuestionId(id);
          document
            .getElementById("clarifications")
            ?.scrollIntoView({ behavior: "smooth" });
        }}
      />

      {project.questions.length ? (
        <details className="card discovery-question-list">
          <summary>
            Discovery questions · {project.questions.length} total ·{" "}
            {questions.length} open
          </summary>
          <ol>
            {project.questions.map((question) => (
              <li key={question.id}>
                <button
                  type="button"
                  disabled={
                    question.status !== "Open" && question.status !== "Deferred"
                  }
                  onClick={() => {
                    setSelectedQuestionId(question.id);
                    document
                      .getElementById("clarifications")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  {question.title}
                </button>
                <span>
                  {question.owner} · {question.purpose ?? "Source gap"} ·{" "}
                  {question.status}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <Card className="readiness-hero readiness-hero--focused">
        <div className="readiness-summary">
          <div className="chip-row">
            <StatusChip
              label={
                !readinessAnalyzed
                  ? "Waiting for source analysis"
                  : questions.length
                    ? `${questions.length} human answer${questions.length === 1 ? "" : "s"} needed`
                    : project.state === "BLOCKED"
                      ? "Drafting decision needed"
                      : "Ready for the next agent"
              }
              tone={
                questions.length || project.state === "BLOCKED"
                  ? "warning"
                  : "success"
              }
            />
            {readinessAnalyzed ? (
              <StatusChip label="Analysis complete" tone="neutral" />
            ) : null}
          </div>
          <h2>
            {!readinessAnalyzed
              ? "Analyze the sources to begin the guided discovery"
              : project.state === "BLOCKED"
                ? `Review the blockers before authorizing a ${artifactLabel} draft`
                : questions.length
                  ? "The readiness agent needs human decisions"
                  : "No open clarification is blocking the draft"}
          </h2>
          <p>
            The readiness agent checks the source package, asks only targeted
            questions, and records every answer before the authoring agent
            builds the {artifactLabel}.
          </p>
          <div className="readiness-facts">
            <span>
              <strong>{includedSources}</strong> included sources
            </span>
            <span>
              <strong>{answeredQuestions}</strong> decisions recorded
            </span>
            <span>
              <strong>{project.readinessFacts.contradictionCount}</strong>{" "}
              contradiction
              {project.readinessFacts.contradictionCount === 1 ? "" : "s"}
            </span>
            <span>
              <strong>{readinessGaps}</strong> documented gap
              {readinessGaps === 1 ? "" : "s"}
            </span>
          </div>
        </div>
        <div className="readiness-next">
          <small>Recommended action</small>
          <strong>{recommendedAction}</strong>
          <Button
            variant="primary"
            icon="sparkle"
            busy={busy === "RUN_READINESS" || busy === "GENERATE_PRD"}
            onClick={() => void runRecommendedAction()}
            data-testid="readiness-recommended-action"
          >
            {recommendedLabel}
          </Button>
        </div>
      </Card>

      <section className="readiness-grid" aria-label="Readiness dimensions">
        <Card>
          <div className="score-card-head">
            <span className="metric-icon metric-icon--teal">
              <Icon name="file" />
            </span>
            <StatusChip
              label={includedSources ? "Available" : "Needed"}
              tone={includedSources ? "success" : "warning"}
            />
          </div>
          <h3>Source package</h3>
          <strong>{includedSources}</strong>
          <p>
            {includedSources} of {project.sources.length} uploaded sources are
            included in the analysis.
          </p>
        </Card>
        <Card>
          <div className="score-card-head">
            <span className="metric-icon metric-icon--blue">
              <Icon name="user" />
            </span>
            <StatusChip
              label={questions.length ? "Action needed" : "Complete"}
              tone={questions.length ? "warning" : "success"}
            />
          </div>
          <h3>Human decisions</h3>
          <strong>{questions.length}</strong>
          <p>
            {questions.length
              ? `${questions.length} targeted question${questions.length === 1 ? " remains" : "s remain"}.`
              : `${answeredQuestions} decision${answeredQuestions === 1 ? " is" : "s are"} recorded for the authoring agent.`}
          </p>
        </Card>
        <Card>
          <div className="score-card-head">
            <span className="metric-icon metric-icon--teal">
              <Icon name="sparkle" />
            </span>
            <StatusChip
              label={
                project.state === "READY_TO_GENERATE" || project.hasPrd
                  ? "Ready"
                  : "Waiting"
              }
              tone={
                project.state === "READY_TO_GENERATE" || project.hasPrd
                  ? "success"
                  : "warning"
              }
            />
          </div>
          <h3>Authoring handoff</h3>
          <strong>
            {project.state === "READY_TO_GENERATE" || project.hasPrd
              ? "Ready"
              : "Pending"}
          </strong>
          <p>
            {project.hasPrd
              ? `The ${artifactLabel} is available for review.`
              : project.state === "READY_TO_GENERATE"
                ? "The authoring agent has the context it needs."
                : `Complete the recommended action to unlock ${artifactLabel} generation.`}
          </p>
        </Card>
      </section>
    </div>
  );
}

function PrdWorkspaceScreen({
  project,
  busy,
  onAction,
  onNavigate,
  onSaveRecord,
  persona,
  reviewTarget,
  onStartNewVersion,
}: ScreenProps) {
  const [activeSectionId, setActiveSectionId] = useState(
    project.prdSections[0]?.id ?? "",
  );
  const [selectedId, setSelectedId] = useState(
    reviewTarget.requirementId ?? project.requirements[0]?.id ?? "",
  );
  const [filter, setFilter] = useState("All requirements");
  const [dirty, setDirty] = useState(false);
  const [description, setDescription] = useState(
    project.requirements[0]?.description ?? "",
  );
  const [citationOpen, setCitationOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<
    "evidence" | "findings" | "history"
  >("evidence");
  const [activeCitation, setActiveCitation] = useState<string | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionContent, setSectionContent] = useState("");
  const currentVersion =
    project.prdVersions.find(
      (version) => version.version === project.version,
    ) ?? project.prdVersions.at(-1);
  const previousVersion =
    project.prdVersions.find(
      (version) => version.versionId === currentVersion?.previousVersionId,
    ) ?? null;
  const versionChanges = currentVersion
    ? comparePrdVersions(previousVersion, currentVersion)
    : [];
  const approved = project.approval === "Approved";
  const activeSection =
    project.prdSections.find((section) => section.id === activeSectionId) ??
    project.prdSections[0];
  const sectionRequirements = activeSection?.requirementIds.length
    ? project.requirements.filter((requirement) =>
        activeSection.requirementIds.includes(requirement.id),
      )
    : [];
  const filteredRequirements = sectionRequirements.filter(
    (requirement) =>
      filter === "All requirements" || requirement.status === filter,
  );
  const selectedRequirement =
    project.requirements.find((item) => item.id === selectedId) ??
    filteredRequirements[0] ??
    project.requirements[0];
  const selectedCitation =
    activeCitation ?? selectedRequirement?.citations[0] ?? null;
  const evidenceSource = selectedCitation
    ? project.sources.find((source) => selectedCitation.includes(source.id))
    : undefined;
  const evidenceChunk =
    evidenceSource && selectedCitation
      ? evidenceSource.contentBlocks.find((chunk) =>
          selectedCitation.includes(chunk.id),
        )
      : undefined;
  const sectionMatches = (
    section: PrdSectionItem | undefined,
    finding: FindingItem,
  ) =>
    Boolean(
      section &&
        finding.affectedSection &&
        finding.affectedSection.split(";").some((target) => {
          const normalized = target.trim().toLowerCase();
          return (
            normalized === section.id.toLowerCase() ||
            normalized === section.title.toLowerCase()
          );
        }),
    );
  const relatedFindings = project.findings.filter(
    (finding) =>
      finding.requirement === selectedRequirement?.id ||
      Boolean(
        selectedRequirement &&
          finding.requirementIds?.includes(selectedRequirement.id),
      ) ||
      sectionMatches(activeSection, finding),
  );
  const conflictingRequirements = project.requirements.filter(
    (item) => item.status === "Conflicting",
  );
  const unresolvedConflictFindings = project.findings.filter(
    (finding) =>
      finding.status === "Open" &&
      (/conflict|contradict|consistency/i.test(
        `${finding.title} ${finding.description}`,
      ) ||
        conflictingRequirements.some(
          (requirement) =>
            finding.requirementIds?.includes(requirement.id) ||
            finding.requirement === requirement.id,
        )),
  );
  const conflictCount =
    unresolvedConflictFindings.length +
    conflictingRequirements.filter(
      (requirement) =>
        !unresolvedConflictFindings.some(
          (finding) =>
            finding.requirementIds?.includes(requirement.id) ||
            finding.requirement === requirement.id,
        ),
    ).length;
  const includedSections = project.prdSections.filter(
    (section) =>
      section.requirementLevel !== "Optional" ||
      Boolean(section.content.trim()),
  );
  const completedSectionCount = includedSections.filter(
    (section) => section.status !== "Empty" && Boolean(section.content.trim()),
  ).length;
  const sectionCompletion = includedSections.length
    ? Math.round((completedSectionCount / includedSections.length) * 100)
    : 0;

  function jumpToSection(section: PrdSectionItem) {
    setActiveSectionId(section.id);
    document
      .getElementById(`prd-section-${section.id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openEvidence(requirement: RequirementItem, citation?: string) {
    setSelectedId(requirement.id);
    const section = project.prdSections.find((section) =>
      section.requirementIds.includes(requirement.id),
    );
    if (section) setActiveSectionId(section.id);
    setActiveCitation(citation ?? requirement.citations[0] ?? null);
    setDrawerTab("evidence");
    setCitationOpen(true);
  }

  function selectRequirement(requirement: RequirementItem) {
    if (
      dirty &&
      !window.confirm("Discard unsaved edits and open another requirement?")
    )
      return;
    setSelectedId(requirement.id);
    setDescription(requirement.description);
    setDirty(false);
  }

  async function savePrd() {
    if (!selectedRequirement) return;
    if (
      await onAction("SAVE_PRD", {
        requirementId: selectedRequirement.id,
        description,
        changeReason: "Manual review edit",
      })
    )
      setDirty(false);
  }

  async function saveSection(section: PrdSectionItem) {
    if (!sectionContent.trim()) return;
    if (
      await onAction("SAVE_PRD", {
        sectionId: section.id,
        content: sectionContent.trim(),
        changeReason: `Manual edit to ${section.title}`,
      })
    ) {
      setEditingSectionId(null);
      setSectionContent("");
    }
  }

  if (!project.hasPrd) {
    return (
      <div className="screen" data-testid="prd-workspace-screen">
        <ScreenHeader
          eyebrow={`Review · ${artifactLabel}`}
          title={`${artifactLabel} workspace`}
          description={`The ${artifactLabel} will appear here after source review and clarification.`}
        />
        <Card>
          <EmptyState
            icon="clipboard"
            title={`Generate the ${artifactLabel} first`}
            action={
              <Button
                variant="primary"
                icon="arrow-right"
                onClick={() => onNavigate("readiness")}
              >
                Continue discovery
              </Button>
            }
          >
            Your source analysis and clarification answers are saved. Finish the
            discovery decision, then hand off to the authoring agent.
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="screen screen--wide" data-testid="prd-workspace-screen">
      <ScreenHeader
        eyebrow={`${artifactLabel} document · Version ${project.version}`}
        title={project.prdTitle}
        description={`Read the complete ${artifactLabel} below. Use the section index to jump anywhere.`}
        actions={
          approved ? (
            downstreamDeliveryEnabled ? (
              <Button
                variant="primary"
                icon="jira"
                busy={busy === "GENERATE_JIRA"}
                onClick={async () => {
                  if (project.jira.length) {
                    onNavigate("jira-backlog");
                    return;
                  }
                  if (await onAction("GENERATE_JIRA"))
                    onNavigate("jira-backlog");
                }}
              >
                {project.jira.length
                  ? "Open epics & stories"
                  : "Generate epics & stories"}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon="download"
                onClick={() => onNavigate("exports")}
              >
                Download signed-off {artifactLabel}
              </Button>
            )
          ) : (
            <Button
              variant="primary"
              icon="shield"
              onClick={() => onNavigate("quality-review")}
            >
              Continue to Quality Review
            </Button>
          )
        }
      />

      {currentVersion ? (
        <DraftFeedbackForm
          key={currentVersion.versionId}
          versionId={currentVersion.versionId}
          sectionId={null}
          actorDisplayName={persona}
          feedback={project.draftFeedback}
          disabled={Boolean(busy)}
          onSave={(input) => onSaveRecord("feedback", input)}
        />
      ) : null}

      <div className="prd-toolbar">
        <Button
          icon="plus"
          onClick={onStartNewVersion}
          disabled={Boolean(busy)}
          data-testid="start-new-version"
        >
          Start new version
        </Button>
        <div className="version-control">
          <StatusChip
            label={`${artifactLabel} document`}
            tone="teal"
            icon="clipboard"
          />
          <span>Version</span>
          <button
            type="button"
            onClick={() => onNavigate("run-history")}
            aria-label="Open version and audit history"
          >
            v{project.version} <Icon name="chevron-down" size={14} />
          </button>
          <StatusChip label={project.approval} />
          <span>{project.prdSections.length} generated sections</span>
        </div>
        {conflictCount ? (
          <Button
            variant="quiet"
            icon="warning"
            data-testid="review-draft-conflicts"
            onClick={() =>
              unresolvedConflictFindings[0]
                ? onNavigate("quality-review", {
                    findingId: unresolvedConflictFindings[0].id,
                  })
                : onNavigate("prd-workspace", {
                    requirementId: conflictingRequirements[0]?.id,
                  })
            }
          >
            Review {conflictCount} unresolved conflict
            {conflictCount === 1 ? "" : "s"}
          </Button>
        ) : null}
      </div>

      <div
        className={`prd-layout ${citationOpen ? "" : "prd-layout--drawer-closed"}`}
      >
        <aside
          className="prd-sections"
          aria-label={`${artifactLabel} sections`}
        >
          <div className="prd-pane-head">
            <div>
              <p className="eyebrow">DOCUMENT</p>
              <h2>{artifactLabel} sections</h2>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="Search sections"
            >
              <Icon name="search" />
            </button>
          </div>
          <nav>
            {project.prdSections.map((section) => {
              const complete = ["Complete", "Approved"].includes(
                section.status,
              );
              const attention =
                section.status === "Empty" &&
                section.requirementLevel !== "Optional";
              const displayStatus =
                section.status === "Empty" &&
                section.requirementLevel === "Optional"
                  ? "Optional, not included"
                  : section.status;
              return (
                <button
                  type="button"
                  className={activeSectionId === section.id ? "active" : ""}
                  key={section.id}
                  onClick={() => jumpToSection(section)}
                >
                  <span
                    className={`section-status section-status--${complete ? "complete" : attention ? "attention" : "neutral"}`}
                    title={displayStatus}
                  >
                    {complete ? (
                      <Icon name="check" size={11} />
                    ) : attention ? (
                      <Icon name="warning" size={11} />
                    ) : (
                      <Icon name="file" size={11} />
                    )}
                  </span>
                  <span>{section.title}</span>
                  {section.requirementIds.length ? (
                    <b>{section.requirementIds.length}</b>
                  ) : null}
                </button>
              );
            })}
          </nav>
          <div className="section-summary">
            <div>
              <span>
                {completedSectionCount} / {includedSections.length} included
                sections
              </span>
              <strong>{sectionCompletion}%</strong>
            </div>
            <ProgressBar
              value={sectionCompletion}
              label={`${artifactLabel} section completion`}
            />
          </div>
        </aside>

        <section
          className="prd-editor"
          aria-label={`Complete ${artifactLabel} document`}
        >
          <div className="prd-editor__head">
            <div>
              <p className="eyebrow">COMPLETE {artifactLabel}</p>
              <h2>{project.prdTitle}</h2>
              <p>
                Version {project.version} · {project.approval} ·{" "}
                {project.prdSections.length} sections
              </p>
            </div>
            <p className="draft-review-guidance">
              {approved
                ? "Approved by the named reviewer"
                : "Review this complete first draft, expand its sources, and leave feedback before sign-off."}
            </p>
          </div>

          <article className="prd-document" data-testid="actual-prd-document">
            {project.prdSections.map((section, sectionIndex) => {
              const requirements = project.requirements.filter((requirement) =>
                section.requirementIds.includes(requirement.id),
              );
              const sectionFindings = project.findings.filter(
                (finding) =>
                  finding.status === "Open" && sectionMatches(section, finding),
              );
              const quality = project.sectionScores.find(
                (score) => score.sectionId === section.id,
              );
              const change = versionChanges.find(
                (change) => change.sectionId === section.id,
              );
              const contentChanged =
                change &&
                (change.before !== change.after ||
                  change.requirementChanges.some(
                    (requirement) =>
                      requirement.before !== requirement.after ||
                      requirement.citationsChanged,
                  ));
              const sectionRevisionIds =
                eligibleRevisionFindingIds(sectionFindings);
              const editingSection = editingSectionId === section.id;
              const provenanceMatch = section.content.match(
                /^(SOURCE_BACKED|INFERRED|MISSING|CONFLICTING|HUMAN_APPROVED)\b[\s:.-]*/,
              );
              const provenance = provenanceMatch?.[1];
              const displaySectionContent = provenanceMatch
                ? section.content.slice(provenanceMatch[0].length).trimStart()
                : section.content;
              return (
                <section
                  id={"prd-section-" + section.id}
                  className={`prd-document-section ${contentChanged ? "prd-document-section--changed" : ""}`}
                  key={section.id}
                >
                  <div className="prd-section-heading">
                    <div>
                      <p className="eyebrow">
                        SECTION {sectionIndex + 1} OF{" "}
                        {project.prdSections.length}
                      </p>
                      <h2>{section.title}</h2>
                    </div>
                    <div className="prd-section-heading__meta">
                      {quality ? (
                        <details
                          className={`section-quality section-quality--${quality.rating === "To be improved" ? "attention" : "good"}`}
                        >
                          <summary>
                            {project.hasQualityReport
                              ? "Quality"
                              : "Draft quality"}
                            : {quality.rating} · {quality.scorePercent}%
                          </summary>
                          <ul>
                            {quality.criteria.map((criterion) => (
                              <li key={criterion.label}>
                                {criterion.passed ? "✓" : "Needs work:"}{" "}
                                {criterion.label}
                              </li>
                            ))}
                          </ul>
                          {quality.relatedFindingIds.map((id) => (
                            <Button
                              key={id}
                              variant="quiet"
                              onClick={() =>
                                onNavigate("quality-review", { findingId: id })
                              }
                            >
                              Review {id}
                            </Button>
                          ))}
                        </details>
                      ) : (
                        <span className="section-quality-pending">
                          Quality review pending
                        </span>
                      )}

                      {provenance && provenance !== "SOURCE_BACKED" ? (
                        <StatusChip
                          label={provenance.toLowerCase().replaceAll("_", " ")}
                          tone={
                            provenance === "SOURCE_BACKED"
                              ? "teal"
                              : provenance === "CONFLICTING"
                                ? "danger"
                                : "warning"
                          }
                        />
                      ) : null}
                      {!approved ? (
                        <div className="prd-section-actions">
                          {sectionRevisionIds.length ? (
                            <Button
                              variant="primary"
                              icon="sparkle"
                              busy={busy === "APPLY_REVISION"}
                              data-testid={`fix-section-${section.id}`}
                              onClick={() =>
                                void onAction("APPLY_REVISION", {
                                  findingIds: sectionRevisionIds,
                                })
                              }
                            >
                              Fix with QA agent
                            </Button>
                          ) : null}
                          <Button
                            icon="edit"
                            data-testid={`edit-section-${section.id}`}
                            onClick={() => {
                              setEditingSectionId(section.id);
                              setSectionContent(displaySectionContent);
                            }}
                          >
                            Edit section
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {contentChanged && change ? (
                    <details className="section-version-change">
                      <summary>
                        {change.kind === "Added"
                          ? "New content"
                          : "Content changed"}{" "}
                        in v{project.version} · inspect changes
                      </summary>
                      <VersionChanges changes={[change]} />
                    </details>
                  ) : null}
                  {editingSection ? (
                    <div className="prd-section-editor">
                      <label>
                        <span>Section content</span>
                        <textarea
                          rows={8}
                          value={sectionContent}
                          onChange={(event) =>
                            setSectionContent(event.target.value)
                          }
                        />
                      </label>
                      <div>
                        <Button
                          variant="quiet"
                          onClick={() => {
                            setEditingSectionId(null);
                            setSectionContent("");
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          icon="check"
                          busy={busy === "SAVE_PRD"}
                          disabled={!sectionContent.trim()}
                          onClick={() => void saveSection(section)}
                        >
                          Save section
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="prd-document-copy">
                      {displaySectionContent}
                    </div>
                  )}

                  {requirements.length ? (
                    <div className="prd-section-requirements">
                      <h3>
                        Requirements <span>{requirements.length}</span>
                      </h3>
                      {requirements.map((requirement) => (
                        <article
                          className="prd-requirement-summary"
                          key={requirement.id}
                          id={`requirement-${requirement.id}`}
                          tabIndex={-1}
                        >
                          <div className="chip-row">
                            <StatusChip label={requirement.id} tone="neutral" />
                            <StatusChip
                              label={requirement.category}
                              tone="info"
                            />
                            {requirement.status === "Conflicting" ||
                            requirement.status === "Inferred" ? (
                              <StatusChip label={requirement.status} />
                            ) : null}
                          </div>
                          <h4>{requirement.title}</h4>
                          <p>{requirement.description}</p>
                          {!approved ? (
                            <RequirementDraftEditor
                              key={`${project.version}-${requirement.id}`}
                              requirementId={requirement.id}
                              description={requirement.description}
                              disabled={Boolean(busy)}
                              onSave={(description) =>
                                onAction("SAVE_PRD", {
                                  requirementId: requirement.id,
                                  description,
                                  changeReason: `Reviewer edit to ${requirement.id}`,
                                })
                              }
                            />
                          ) : null}

                          {requirement.criteria.length ? (
                            <>
                              <h5>Acceptance criteria</h5>
                              <ol>
                                {requirement.criteria.map((criterion) => (
                                  <li key={criterion}>{criterion}</li>
                                ))}
                              </ol>
                            </>
                          ) : null}
                          {requirement.citations.length ? (
                            <div className="citation-list">
                              {requirement.citations.map((citation) => (
                                <button
                                  type="button"
                                  key={citation}
                                  onClick={() =>
                                    openEvidence(requirement, citation)
                                  }
                                >
                                  <Icon name="link" size={14} />
                                  {citation}
                                  <Icon name="external" size={12} />
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {currentVersion ? (
                    <DraftFeedbackForm
                      key={`${currentVersion.versionId}-${section.id}`}
                      versionId={currentVersion.versionId}
                      sectionId={section.id}
                      actorDisplayName={persona}
                      feedback={project.draftFeedback}
                      disabled={Boolean(busy)}
                      onSave={(input) => onSaveRecord("feedback", input)}
                    />
                  ) : null}
                </section>
              );
            })}
          </article>
        </section>

        <section className="prd-editor prd-editor--legacy" aria-hidden="true">
          <div className="prd-editor__head">
            <div>
              <p className="eyebrow">
                SECTION {(activeSection?.order ?? 0) + 1} OF{" "}
                {project.prdSections.length}
              </p>
              <h2>{activeSection?.title ?? `${artifactLabel} section`}</h2>
              <p>
                Content from {artifactLabel} version {project.version}.
              </p>
            </div>
            {sectionRequirements.length ? (
              <label className="compact-select">
                <Icon name="filter" size={15} />
                <select
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  aria-label="Filter requirements"
                >
                  <option>All requirements</option>
                  <option>Source-backed</option>
                  <option>Human-approved</option>
                  <option>Inferred</option>
                  <option>Conflicting</option>
                </select>
              </label>
            ) : null}
          </div>

          {activeSection ? (
            <article className="prd-document-section">
              <div className="chip-row">
                <StatusChip
                  label={
                    activeSection.status === "Empty" &&
                    activeSection.requirementLevel === "Optional"
                      ? "Optional, not included"
                      : activeSection.status
                  }
                  tone={
                    activeSection.status === "Approved"
                      ? "success"
                      : activeSection.status === "Empty" &&
                          activeSection.requirementLevel !== "Optional"
                        ? "warning"
                        : "neutral"
                  }
                />
                <StatusChip
                  label={`${activeSection.requirementIds.length} linked requirement${activeSection.requirementIds.length === 1 ? "" : "s"}`}
                  tone="neutral"
                />
              </div>
              <div className="prd-document-copy">{activeSection.content}</div>
            </article>
          ) : (
            <EmptyState icon="clipboard" title="No generated sections">
              Generate the {artifactLabel} again to create its document
              sections.
            </EmptyState>
          )}

          {sectionRequirements.length ? (
            <div
              className="requirement-tabs"
              role="tablist"
              aria-label="Requirements linked to this section"
            >
              {filteredRequirements.map((requirement) => (
                <button
                  role="tab"
                  aria-selected={selectedRequirement?.id === requirement.id}
                  className={
                    selectedRequirement?.id === requirement.id ? "active" : ""
                  }
                  key={requirement.id}
                  onClick={() => selectRequirement(requirement)}
                >
                  {requirement.id}
                  <span
                    className={`legend-dot legend-dot--${requirement.status === "Source-backed" || requirement.status === "Human-approved" ? "success" : requirement.status === "Inferred" ? "warning" : "danger"}`}
                  />
                </button>
              ))}
            </div>
          ) : null}

          {sectionRequirements.length && selectedRequirement ? (
            <article
              className={`requirement-editor requirement-editor--${selectedRequirement.status.toLowerCase()}`}
            >
              <header>
                <div className="chip-row">
                  <StatusChip label={selectedRequirement.id} tone="neutral" />
                  <StatusChip
                    label={selectedRequirement.category}
                    tone="info"
                  />
                  <StatusChip
                    label={selectedRequirement.priority}
                    tone="neutral"
                  />
                  <StatusChip label={selectedRequirement.status} />
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="More requirement actions"
                >
                  <Icon name="more" />
                </button>
              </header>
              {selectedRequirement.status === "Inferred" ? (
                <div className="inference-banner">
                  <Icon name="warning" size={16} />
                  <span>
                    <strong>Inferred content.</strong> No authoritative citation
                    supports this requirement yet. Confirm or remove before
                    approval.
                  </span>
                </div>
              ) : null}
              {selectedRequirement.status === "Human-approved" ? (
                <div className="inference-banner inference-banner--approved">
                  <Icon name="check" size={16} />
                  <span>
                    <strong>Human-approved assumption.</strong> The approval
                    record explicitly accepts this item for the final{" "}
                    {artifactLabel}.
                  </span>
                </div>
              ) : null}
              {selectedRequirement.status === "Conflicting" ? (
                <div className="inference-banner inference-banner--danger">
                  <Icon name="warning" size={16} />
                  <span>
                    <strong>Conflicting evidence.</strong> Retention duration is
                    deliberately unresolved and blocks approval.
                  </span>
                </div>
              ) : null}
              <label className="editable-title">
                <span>Requirement title</span>
                <input defaultValue={selectedRequirement.title} readOnly />
              </label>
              <label className="editable-content">
                <span>Description</span>
                <textarea
                  rows={4}
                  value={description}
                  readOnly={approved}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <div className="criteria-block">
                <div className="block-heading">
                  <h3>Acceptance criteria</h3>
                  <span>{selectedRequirement.criteria.length} criteria</span>
                </div>
                <ol>
                  {selectedRequirement.criteria.map((criterion, index) => (
                    <li key={criterion}>
                      <span>{index + 1}</span>
                      <textarea
                        rows={2}
                        defaultValue={criterion}
                        readOnly
                        aria-label={`Acceptance criterion ${index + 1}`}
                      />
                    </li>
                  ))}
                </ol>
              </div>
              <div className="citation-block">
                <div className="block-heading">
                  <h3>Source evidence</h3>
                  <span>{selectedRequirement.citations.length} citations</span>
                </div>
                {selectedRequirement.citations.length ? (
                  <div className="citation-list">
                    {selectedRequirement.citations.map((citation) => (
                      <button
                        type="button"
                        key={citation}
                        onClick={() =>
                          openEvidence(selectedRequirement, citation)
                        }
                      >
                        <Icon name="link" size={14} />
                        {citation}
                        <Icon name="external" size={12} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline">
                    <Icon name="warning" size={15} /> No source citation. This
                    requirement is inferred.
                  </p>
                )}
              </div>
              <footer className="editor-savebar">
                <span>
                  {approved ? (
                    <>
                      <Icon name="check" size={15} /> Final approved version
                    </>
                  ) : dirty ? (
                    <>
                      <span className="status-dot status-dot--warning" />{" "}
                      Unsaved changes
                    </>
                  ) : (
                    <>
                      <Icon name="check" size={15} /> All changes saved
                    </>
                  )}
                </span>
                {!approved ? (
                  <div>
                    <Button
                      variant="quiet"
                      disabled={!dirty}
                      onClick={() => {
                        setDescription(selectedRequirement.description);
                        setDirty(false);
                      }}
                    >
                      Discard
                    </Button>
                    <Button
                      variant="primary"
                      icon="check"
                      busy={busy === "SAVE_PRD"}
                      disabled={!dirty}
                      onClick={() => void savePrd()}
                      data-testid="save-prd"
                    >
                      Save changes
                    </Button>
                  </div>
                ) : null}
              </footer>
            </article>
          ) : sectionRequirements.length ? (
            <EmptyState icon="filter" title="No matching requirements">
              Change the active filter to see requirements.
            </EmptyState>
          ) : null}
        </section>

        <aside
          className="evidence-drawer"
          aria-label="Source evidence and review details"
        >
          <div className="evidence-tabs">
            <button
              className={drawerTab === "evidence" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("evidence")}
            >
              Evidence <span>{selectedRequirement?.citations.length ?? 0}</span>
            </button>
            <button
              className={drawerTab === "findings" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("findings")}
            >
              Findings <span>{relatedFindings.length}</span>
            </button>
            <button
              className={drawerTab === "history" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("history")}
            >
              History
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Close evidence drawer"
              onClick={() => setCitationOpen(false)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="evidence-content">
            {drawerTab === "evidence" ? (
              <>
                <p className="eyebrow">SUPPORTING SOURCE</p>
                {selectedRequirement?.citations.length ? (
                  <>
                    <div className="drawer-citation-list">
                      {selectedRequirement.citations.map((citation) => (
                        <button
                          type="button"
                          className={
                            citation === selectedCitation ? "active" : ""
                          }
                          key={citation}
                          onClick={() => setActiveCitation(citation)}
                        >
                          <Icon name="link" size={13} /> {citation}
                        </button>
                      ))}
                    </div>
                    {evidenceSource && evidenceChunk ? (
                      <>
                        <div className="evidence-source">
                          <span className="file-tile">SRC</span>
                          <div>
                            <strong>{evidenceSource.name}</strong>
                            <small>
                              {evidenceSource.id} · {evidenceSource.authority}
                            </small>
                          </div>
                        </div>
                        <div className="evidence-quote">
                          <span>{evidenceChunk.heading}</span>
                          <blockquote>{evidenceChunk.text}</blockquote>
                        </div>
                      </>
                    ) : (
                      <EmptyState
                        icon="warning"
                        title="Stored citation could not be resolved"
                      >
                        Open the source library to inspect the available
                        document chunks.
                      </EmptyState>
                    )}
                    <Button
                      className="button--full"
                      icon="external"
                      onClick={() => onNavigate("sources")}
                    >
                      Open source library
                    </Button>
                  </>
                ) : (
                  <EmptyState
                    icon="link"
                    title="This requirement is explicitly inferred"
                    action={
                      <Button onClick={() => onNavigate("sources")}>
                        View source library
                      </Button>
                    }
                  >
                    No source citation is attached. Keep it visible as an
                    assumption or edit the {artifactLabel} before sign-off.
                  </EmptyState>
                )}
              </>
            ) : drawerTab === "findings" ? (
              <>
                <p className="eyebrow">RELATED QA FINDINGS</p>
                {relatedFindings.length ? (
                  <div className="drawer-finding-list">
                    {relatedFindings.map((finding) => {
                      const canFix = eligibleRevisionFindingIds([finding]);
                      return (
                        <article className="drawer-finding" key={finding.id}>
                          <div className="chip-row">
                            <StatusChip label={finding.severity} />
                            <StatusChip label={finding.status} tone="neutral" />
                          </div>
                          <strong>{finding.title}</strong>
                          <p>{finding.description}</p>
                          {finding.remediation ? (
                            <small>{finding.remediation}</small>
                          ) : null}
                          <div>
                            {canFix.length ? (
                              <Button
                                variant="primary"
                                icon="sparkle"
                                busy={busy === "APPLY_REVISION"}
                                onClick={() =>
                                  void onAction("APPLY_REVISION", {
                                    findingIds: canFix,
                                  })
                                }
                              >
                                Fix with QA agent
                              </Button>
                            ) : null}
                            <Button
                              onClick={() =>
                                onNavigate("quality-review", {
                                  findingId: finding.id,
                                })
                              }
                            >
                              Open in quality review
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState icon="check" title="No related QA findings">
                    This requirement and section have no recorded review items.
                  </EmptyState>
                )}
              </>
            ) : (
              <>
                <p className="eyebrow">AGENT RUN HISTORY</p>
                {project.runs.length ? (
                  <div className="drawer-history-list">
                    {project.runs.slice(0, 6).map((run) => (
                      <article key={run.id}>
                        <span className="metric-icon metric-icon--blue">
                          <Icon name="sparkle" size={14} />
                        </span>
                        <div>
                          <strong>{run.operation}</strong>
                          <small>
                            {run.model} · {run.duration} · {run.status}
                          </small>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon="history" title="No agent runs yet">
                    Agent activity will appear after the first workflow step.
                  </EmptyState>
                )}
                <Button
                  className="button--full"
                  icon="external"
                  onClick={() => onNavigate("run-history")}
                >
                  Open full run history
                </Button>
              </>
            )}
          </div>
        </aside>
        {!citationOpen ? (
          <button
            className="drawer-opener"
            type="button"
            onClick={() => setCitationOpen(true)}
          >
            <Icon name="link" size={16} /> Evidence
          </button>
        ) : null}
      </div>
    </div>
  );
}

function QualityReviewScreen({
  project,
  busy,
  persona,
  onAction,
  onApprove,
  onNavigate,
}: ScreenProps) {
  const [severity, setSeverity] = useState("All severities");
  const [editingFindingId, setEditingFindingId] = useState<string | null>(null);
  const [findingDraft, setFindingDraft] = useState("");
  const overall = project.qualityScore;
  const openFindings = project.findings.filter(
    (finding) => finding.status === "Open",
  );
  const visibleFindings = openFindings.filter(
    (finding) => severity === "All severities" || finding.severity === severity,
  );
  const revisionFindingIds = eligibleRevisionFindingIds(project.findings);
  const countBySeverity = (value: FindingItem["severity"]) =>
    openFindings.filter((finding) => finding.severity === value).length;
  const criticalCount = countBySeverity("Critical");
  const humanOwnedFindings = openFindings.filter(
    (finding) => finding.humanJudgmentRequired === true,
  );
  const revisionRequired = project.state === "REVISION_REQUIRED";
  const revisionAvailable = revisionRequired && revisionFindingIds.length > 0;
  const uncitedRequirements = project.requirements.filter(
    (requirement) => requirement.citations.length === 0,
  );
  const citationRepairs = reviewedCitationRepairs(project);
  const citationRepairReady =
    project.state === "HUMAN_REVIEW" &&
    openFindings.length === 0 &&
    overall >= project.qualityThreshold &&
    uncitedRequirements.length > 0 &&
    citationRepairs.length === uncitedRequirements.length;
  const approvalReady =
    project.state === "HUMAN_REVIEW" &&
    openFindings.length === 0 &&
    criticalCount === 0 &&
    revisionFindingIds.length === 0 &&
    overall >= project.qualityThreshold &&
    uncitedRequirements.length === 0;
  const approved = project.approval === "Approved";
  const latestRevisionRun = project.runs.find((run) => run.step === "revision");
  const qaAgentRun =
    latestRevisionRun ?? project.runs.find((run) => run.step === "review");
  const qaAgentStatus =
    busy === "APPLY_REVISION"
      ? "Working"
      : approved
        ? "Completed"
        : revisionAvailable
          ? "Ready"
          : approvalReady || citationRepairReady
            ? "Ready for approval"
            : latestRevisionRun
              ? latestRevisionRun.status === "Needs review" ||
                humanOwnedFindings.length
                ? "Human handoff"
                : "Completed"
              : revisionRequired || humanOwnedFindings.length
                ? "Human handoff"
                : approvalReady || approved
                  ? "Not needed"
                  : project.hasQualityReport
                    ? openFindings.length
                      ? "Human handoff"
                      : "Not needed"
                    : "Standing by";
  const qaAgentTone: Tone =
    qaAgentStatus === "Completed" ||
    qaAgentStatus === "Not needed" ||
    qaAgentStatus === "Ready for approval"
      ? "success"
      : qaAgentStatus === "Human handoff"
        ? "warning"
        : qaAgentStatus === "Ready" || qaAgentStatus === "Working"
          ? "teal"
          : "neutral";
  const qaAgentSummary =
    busy === "APPLY_REVISION"
      ? `Updating the canonical ${artifactLabel} and rerunning the Quality Guide checks.`
      : approved
        ? `The signed-off ${artifactLabel} is complete and ready to download.`
        : revisionAvailable
          ? `Ready to fix ${revisionFindingIds.length} finding${revisionFindingIds.length === 1 ? "" : "s"} in one controlled pass.`
          : approvalReady
            ? `The Quality Guide gates are complete. ${artifactLabel} approval is ready for the named reviewer.`
            : citationRepairReady
              ? `${uncitedRequirements.length} reviewed source link${uncitedRequirements.length === 1 ? " is" : "s are"} ready to attach before approval.`
              : latestRevisionRun?.status === "Needs review"
                ? `The proposed edit could not be safely applied. Review the unchanged ${artifactLabel} and the owner decision.`
                : latestRevisionRun
                  ? humanOwnedFindings.length
                    ? "The AI pass is complete. Remaining items require an accountable owner's decision."
                    : `Automated fixes are applied and the revised ${artifactLabel} has been rechecked.`
                  : revisionRequired || humanOwnedFindings.length
                    ? "The open findings require human judgment, so the agent has stopped safely."
                    : approvalReady || approved
                      ? "The review found no safe automated changes to apply."
                      : project.hasQualityReport
                        ? openFindings.length
                          ? "The review is complete. Remaining items require human judgment or a manual BRD edit."
                          : "The review found no safe automated changes to apply."
                        : "Standing by for the quality review results.";

  function editTarget(finding: FindingItem) {
    const requirement = finding.requirement
      ? project.requirements.find((item) => item.id === finding.requirement)
      : undefined;
    if (requirement) {
      return {
        kind: "requirement" as const,
        id: requirement.id,
        label: requirement.id,
        content: requirement.description,
      };
    }
    const normalize = (value: string) =>
      value.toLowerCase().replaceAll(/[^a-z0-9]+/g, "");
    const targets =
      finding.affectedSection?.split(";").map((item) => normalize(item)) ?? [];
    const section = project.prdSections.find((candidate) =>
      targets.some(
        (target) =>
          target === normalize(candidate.id) ||
          target === normalize(candidate.title),
      ),
    );
    return section
      ? {
          kind: "section" as const,
          id: section.id,
          label: section.title,
          content: section.content,
        }
      : null;
  }

  async function saveFinding(finding: FindingItem) {
    const target = editTarget(finding);
    if (!target || !findingDraft.trim()) return;
    const saved = await onAction("SAVE_PRD", {
      ...(target.kind === "requirement"
        ? { requirementId: target.id, description: findingDraft.trim() }
        : { sectionId: target.id, content: findingDraft.trim() }),
      changeReason: `Inline QA remediation for ${finding.id}`,
    });
    if (saved) {
      setEditingFindingId(null);
      setFindingDraft("");
    }
  }

  async function prepareApproval() {
    for (const repair of citationRepairs) {
      const saved = await onAction("SAVE_PRD", {
        ...repair,
        changeReason: `Attach the QA agent's reviewed source to ${repair.requirementId}`,
      });
      if (!saved) return;
    }
    onApprove();
  }

  async function confirmHumanFinding(finding: FindingItem) {
    await onAction("OVERRIDE_BLOCKER", {
      findingId: finding.id,
      rationale:
        "Accepted with the unresolved decision retained visibly for accountable-owner confirmation.",
      actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
      actorDisplayName: persona,
    });
  }

  if (!project.hasPrd) {
    return (
      <div className="screen" data-testid="quality-review-screen">
        <ScreenHeader
          eyebrow="Review · Independent checks"
          title="Domain Quality Guide review"
          description={`Quality checks start after the drafting agent creates the ${artifactLabel}.`}
        />
        <Card data-testid="quality-scorecard">
          <EmptyState
            icon="shield"
            title={`Generate the ${artifactLabel} before reviewing it`}
            action={
              <Button
                variant="primary"
                icon="arrow-right"
                onClick={() => onNavigate("readiness")}
              >
                Continue discovery
              </Button>
            }
          >
            Your analysis and human answers are saved. Complete the discovery
            handoff, generate the draft, then run the independent review.
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (!project.hasQualityReport) {
    return (
      <div className="screen" data-testid="quality-review-screen">
        <ScreenHeader
          eyebrow="Review · Independent checks"
          title="Domain Quality Guide review"
          description={`Run the required checks against this ${artifactLabel} version.`}
        />
        <Card data-testid="quality-scorecard">
          <EmptyState
            icon="shield"
            title="QA review agent is ready"
            action={
              <Button
                variant="primary"
                icon="sparkle"
                busy={busy === "RUN_REVIEW"}
                data-testid="run-quality-review"
                onClick={() => void onAction("RUN_REVIEW")}
              >
                Run QA review agent
              </Button>
            }
          >
            This pass checks traceability, testability, contradictions, and
            missing non-functional requirements before human approval.
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="screen" data-testid="quality-review-screen">
      <ScreenHeader
        eyebrow="Review · Independent checks"
        title="Domain Quality Guide review"
        description="The critic and citation agents check template fidelity, source traceability, bank specificity, testability, and control gaps."
      />

      <Card className="quality-hero" data-testid="quality-scorecard">
        <div className="quality-score">
          <span>Quality Guide indicator</span>
          <strong>{overall}</strong>
          <small>out of 100</small>
          <ProgressBar
            value={overall}
            tone={approved ? "teal" : "warning"}
            label="Composite quality indicator"
          />
        </div>
        <div className="quality-hero__summary">
          <div className="chip-row">
            <StatusChip
              label={
                approved
                  ? "Approved"
                  : revisionAvailable
                    ? "Revision required"
                    : humanOwnedFindings.length
                      ? "Human decision required"
                      : revisionRequired
                        ? "Human review required"
                        : "Ready for approval"
              }
              tone={
                approved
                  ? "success"
                  : revisionAvailable
                    ? "warning"
                    : humanOwnedFindings.length
                      ? "warning"
                      : revisionRequired
                        ? "warning"
                        : "success"
              }
            />
            <StatusChip label={`Reviewed v${project.version}`} tone="info" />
          </div>
          <h2>
            {approved
              ? `The ${artifactLabel} has named-reviewer sign-off`
              : revisionAvailable
                ? `${revisionFindingIds.length} finding${revisionFindingIds.length === 1 ? " is" : "s are"} ready to fix`
                : humanOwnedFindings.length
                  ? `${humanOwnedFindings.length} human decision${humanOwnedFindings.length === 1 ? " remains" : "s remain"}`
                  : revisionRequired
                    ? "The remaining findings need a human decision"
                    : "The current draft is ready for BA / SME sign-off"}
          </h2>
          <p>
            {approved
              ? "The AI checks are complete and the remaining human-owned decisions are recorded in the approval audit."
              : revisionAvailable
                ? `Apply the suggested fixes, then inspect the revised ${artifactLabel} before sign-off.`
                : humanOwnedFindings.length
                  ? `Open the affected ${artifactLabel} content, implement the recommendation, and review the updated result before sign-off.`
                  : revisionRequired
                    ? "No automated edit is safe for these items. Review the findings below and record the accountable owner's decision."
                    : "Automated checks are complete. A named BA or SME remains responsible for the final score and sign-off."}
          </p>
          <div className="quality-counts">
            <span>
              <strong className="text-danger">{criticalCount}</strong>Critical
            </span>
            <span>
              <strong className="text-warning">
                {countBySeverity("High")}
              </strong>
              High
            </span>
            <span>
              <strong>{countBySeverity("Medium")}</strong>Medium
            </span>
            <span>
              <strong>{countBySeverity("Low")}</strong>Low
            </span>
          </div>
        </div>
        <div className="quality-hero__actions">
          <div className="quality-agent" data-testid="qa-remediation-agent">
            <div className="quality-agent__identity">
              <span className="quality-agent__icon">
                <Icon name="sparkle" size={17} />
              </span>
              <div>
                <small>QA REMEDIATION AGENT</small>
                <strong>Citation & remediation agent</strong>
              </div>
            </div>
            <StatusChip label={qaAgentStatus} tone={qaAgentTone} />
            <p data-testid="qa-remediation-status">{qaAgentSummary}</p>
            {qaAgentRun ? (
              <div className="quality-agent__model">
                <span>QA model</span>
                <strong data-testid="qa-agent-model">{qaAgentRun.model}</strong>
              </div>
            ) : null}
          </div>
          {approved ? (
            downstreamDeliveryEnabled ? (
              <Button onClick={() => onNavigate("jira-backlog")}>
                Open epics & stories
              </Button>
            ) : (
              <Button icon="download" onClick={() => onNavigate("exports")}>
                Download signed-off {artifactLabel}
              </Button>
            )
          ) : revisionAvailable ? (
            <Button
              variant="primary"
              icon="sparkle"
              busy={busy === "APPLY_REVISION"}
              data-testid="run-qa-remediation-agent"
              onClick={() =>
                void onAction("APPLY_REVISION", {
                  findingIds: revisionFindingIds,
                })
              }
            >
              Fix {revisionFindingIds.length} finding
              {revisionFindingIds.length === 1 ? "" : "s"} with QA agent
            </Button>
          ) : approvalReady ? (
            <Button
              variant="primary"
              icon="check"
              data-testid="signoff-brd-from-quality"
              onClick={onApprove}
            >
              Approve {artifactLabel}
            </Button>
          ) : citationRepairReady ? (
            <Button
              variant="primary"
              icon="check"
              busy={busy === "SAVE_PRD"}
              data-testid="prepare-and-approve-brd"
              onClick={() => void prepareApproval()}
            >
              Prepare & approve {artifactLabel}
            </Button>
          ) : humanOwnedFindings[0] ? (
            <Button
              variant="primary"
              icon="check"
              busy={busy === "OVERRIDE_BLOCKER"}
              data-testid="confirm-human-finding-from-quality"
              onClick={() => void confirmHumanFinding(humanOwnedFindings[0]!)}
            >
              Confirm decision and continue
            </Button>
          ) : openFindings.length ? (
            <Button
              variant="primary"
              onClick={() =>
                document
                  .getElementById("review-findings")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Review open items
            </Button>
          ) : project.state === "HUMAN_REVIEW" ? (
            <Button
              data-testid="review-approval-requirements"
              onClick={() => {
                const details =
                  document.querySelector<HTMLDetailsElement>(
                    ".quality-breakdown",
                  );
                if (details) {
                  details.open = true;
                  details.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }
              }}
            >
              Review approval requirements
            </Button>
          ) : null}
        </div>
      </Card>

      <details className="quality-breakdown">
        <summary>View Quality Guide score details</summary>
        <div className="section-title">
          <div>
            <p className="eyebrow">SCORE DETAILS</p>
            <h2>How the score was calculated</h2>
            <p>Each check shows the values used.</p>
          </div>
        </div>
        <div className="quality-grid">
          {project.quality.map((metric) => {
            const percent = qualityMetricPercent(
              metric.numerator,
              metric.denominator,
            );
            return (
              <Card className="quality-metric" key={metric.label}>
                <div className="quality-metric__head">
                  <StatusChip label={metric.status} />
                  <span>{percent}%</span>
                </div>
                <h3>{metric.label}</h3>
                <ProgressBar
                  value={percent}
                  tone={
                    metric.status === "Blocked"
                      ? "danger"
                      : metric.status === "Attention"
                        ? "warning"
                        : "teal"
                  }
                  label={metric.label}
                />
                <dl>
                  <div>
                    <dt>Numerator</dt>
                    <dd>{metric.numerator} passing</dd>
                  </div>
                  <div>
                    <dt>Denominator</dt>
                    <dd>{metric.denominator} evaluated</dd>
                  </div>
                </dl>
                <p className="calculation">
                  <Icon name="code" size={14} /> {metric.numerator} ÷{" "}
                  {metric.denominator} = {percent}%
                </p>
                <small>{metric.calculation}</small>
              </Card>
            );
          })}
          <Card className="quality-metric">
            <div className="quality-metric__head">
              <StatusChip
                label={criticalCount ? "Attention" : "Resolved"}
                tone={criticalCount ? "warning" : "success"}
              />
              <span>{criticalCount}</span>
            </div>
            <h3>Open critical decisions</h3>
            <ProgressBar
              value={criticalCount ? 20 : 100}
              tone={criticalCount ? "danger" : "teal"}
              label="Open critical decision status"
            />
            <dl>
              <div>
                <dt>Open</dt>
                <dd>
                  {criticalCount} decision{criticalCount === 1 ? "" : "s"}
                </dd>
              </div>
              <div>
                <dt>Target</dt>
                <dd>0 conflicts</dd>
              </div>
            </dl>
            <p className="calculation">
              <Icon name="link" size={14} /> Open Critical findings ={" "}
              {criticalCount}
            </p>
            <small>
              Count of unresolved authoritative-source contradictions.
            </small>
          </Card>
          {!project.quality.some((metric) =>
            metric.label.toLowerCase().includes("human approval"),
          ) ? (
            <Card className="quality-metric">
              <div className="quality-metric__head">
                <StatusChip
                  label={approved ? "Complete" : "Incomplete"}
                  tone={approved ? "success" : "warning"}
                />
                <span>{approved ? 100 : 0}%</span>
              </div>
              <h3>BA / SME sign-off</h3>
              <ProgressBar
                value={approved ? 100 : 0}
                tone={approved ? "teal" : "warning"}
                label="Human approval completion"
              />
              <dl>
                <div>
                  <dt>Approved</dt>
                  <dd>{approved ? 1 : 0} reviewer</dd>
                </div>
                <div>
                  <dt>Required</dt>
                  <dd>1 reviewer</dd>
                </div>
              </dl>
              <p className="calculation">
                <Icon name="user" size={14} /> {approved ? 1 : 0} ÷ 1 ={" "}
                {approved ? 100 : 0}%
              </p>
              <small>
                Named-reviewer sign-off locks this version; later changes create
                a new version.
              </small>
            </Card>
          ) : null}
        </div>
      </details>

      <section id="review-findings" className="findings-section">
        <div className="section-title findings-header">
          <div>
            <p className="eyebrow">OPEN ITEMS</p>
            <h2>Review findings</h2>
            <p>
              See what needs attention, why it matters, and who must decide.
            </p>
          </div>
          <div className="findings-controls">
            <span className="findings-count">
              <strong>{openFindings.length}</strong> open
            </span>
            <label className="compact-select">
              <Icon name="filter" size={15} />
              <span className="sr-only">Filter findings by severity</span>
              <select
                aria-label="Filter findings by severity"
                value={severity}
                onChange={(event) => setSeverity(event.target.value)}
              >
                <option>All severities</option>
                <option>Critical</option>
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </label>
          </div>
        </div>
        {visibleFindings.length ? (
          visibleFindings.map((finding) => {
            const target = editTarget(finding);
            const editing = editingFindingId === finding.id;
            return (
              <Card
                className={`finding-card finding-card--${finding.severity.toLowerCase()}`}
                key={finding.id}
                id={`finding-${finding.id}`}
                tabIndex={-1}
                data-testid={`review-finding-${finding.id}`}
                data-resolution={
                  finding.humanJudgmentRequired ? "human" : "auto"
                }
              >
                <span className="finding-severity">
                  <Icon name="warning" size={18} />
                </span>
                <div className="finding-body">
                  <div className="chip-row">
                    <StatusChip label={finding.severity} />
                    <StatusChip label={finding.id} tone="neutral" />
                    <StatusChip
                      label={finding.status}
                      tone={finding.status === "Open" ? "warning" : "success"}
                    />
                    {finding.status === "Open" &&
                    (finding.requirement || finding.affectedSection) ? (
                      <StatusChip
                        label={
                          finding.humanJudgmentRequired
                            ? "Human decision"
                            : "Safe to revise"
                        }
                        tone={
                          finding.humanJudgmentRequired ? "warning" : "info"
                        }
                      />
                    ) : null}
                    {finding.requirement ? (
                      <StatusChip label={finding.requirement} tone="neutral" />
                    ) : null}
                    {finding.affectedSection ? (
                      <StatusChip
                        label={finding.affectedSection}
                        tone="neutral"
                      />
                    ) : null}
                  </div>
                  <h3>{finding.title}</h3>
                  <p>{finding.description}</p>
                  <div className="finding-recommendation">
                    <strong>Recommended resolution</strong>
                    <span>
                      {finding.remediation ??
                        `Edit the affected ${artifactLabel} content, then review the updated quality result.`}
                    </span>
                  </div>
                  {editing && target ? (
                    <div
                      className="prd-section-editor finding-inline-editor"
                      data-testid={`inline-finding-editor-${finding.id}`}
                    >
                      <label>
                        <span>Edit {target.label} directly</span>
                        <textarea
                          rows={6}
                          value={findingDraft}
                          onChange={(event) =>
                            setFindingDraft(event.target.value)
                          }
                        />
                      </label>
                      <div>
                        <Button
                          variant="quiet"
                          onClick={() => {
                            setEditingFindingId(null);
                            setFindingDraft("");
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          icon="check"
                          busy={busy === "SAVE_PRD"}
                          disabled={
                            !findingDraft.trim() ||
                            findingDraft.trim() === target.content.trim()
                          }
                          data-testid={`save-finding-${finding.id}`}
                          onClick={() => void saveFinding(finding)}
                        >
                          Save directly to {artifactLabel}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="finding-actions">
                  {eligibleRevisionFindingIds([finding]).length ? (
                    <Button
                      variant="primary"
                      icon="sparkle"
                      busy={busy === "APPLY_REVISION"}
                      data-testid={`fix-finding-${finding.id}`}
                      onClick={() =>
                        void onAction("APPLY_REVISION", {
                          findingIds: [finding.id],
                        })
                      }
                    >
                      Fix with QA agent
                    </Button>
                  ) : null}
                  {target ? (
                    <Button
                      icon="edit"
                      data-testid={`edit-finding-${finding.id}`}
                      onClick={() => {
                        setEditingFindingId(editing ? null : finding.id);
                        setFindingDraft(editing ? "" : target.content);
                      }}
                    >
                      {editing ? "Close editor" : "Edit here"}
                    </Button>
                  ) : null}
                  {finding.status === "Open" &&
                  finding.humanJudgmentRequired ? (
                    <Button
                      variant="primary"
                      busy={busy === "OVERRIDE_BLOCKER"}
                      data-testid={`confirm-finding-${finding.id}`}
                      onClick={() => void confirmHumanFinding(finding)}
                    >
                      Confirm and continue
                    </Button>
                  ) : null}
                </div>
              </Card>
            );
          })
        ) : (
          <EmptyState
            icon="check"
            title={
              openFindings.length
                ? "No findings match this filter"
                : "No open findings"
            }
          >
            {openFindings.length
              ? "Choose another severity to review the remaining findings."
              : "AI remediation is complete and human-owned decisions are recorded in the approval history."}
          </EmptyState>
        )}
      </section>
    </div>
  );
}

function JiraBacklogScreen({
  project,
  busy,
  onAction,
  onApprove,
  onNavigate,
}: ScreenProps) {
  const [view, setView] = useState<"hierarchy" | "table">("hierarchy");
  const [expanded, setExpanded] = useState<string | null>(
    project.jira.find((item) => item.type === "Story")?.id ?? null,
  );
  const [copied, setCopied] = useState<string | null>(null);
  const approved = project.approval === "Approved";
  const epics = project.jira.filter((item) => item.type === "Epic");
  const approvedItems = project.jira.filter(
    (item) => item.approvalStatus === "Approved",
  ).length;
  const criticalCount = project.findings.filter(
    (finding) => finding.status === "Open" && finding.severity === "Critical",
  ).length;
  const canApprove = project.state === "HUMAN_REVIEW" && criticalCount === 0;
  const backlogGenerated =
    project.jira.some((item) => item.type === "Epic") &&
    project.jira.some((item) => item.type === "Story");
  const dryRunPassed =
    backlogGenerated &&
    project.jira.every((item) => item.publicationStatus === "Dry run valid");

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  }

  function storyText(item: JiraItem) {
    return `${item.type}: ${item.summary}\n\nAcceptance criteria:\n${item.criteria.map((criterion) => `- ${criterion}`).join("\n")}\n\nRequirements: ${item.requirementIds.join(", ")}\nLabels: ${item.labels.join(", ")}`;
  }

  return (
    <div className="screen" data-testid="jira-backlog-screen">
      <ScreenHeader
        eyebrow="Deliver · Epics and stories"
        title="Jira backlog"
        description="Epics and stories generated from the approved PRD. Publishing requires separate confirmation."
        actions={
          <>
            <Button
              icon="copy"
              disabled={!approved}
              onClick={() =>
                void copyText(
                  "all",
                  project.jira.map(storyText).join("\n\n---\n\n"),
                )
              }
            >
              {copied === "all" ? "Copied all" : "Copy all stories"}
            </Button>
            <Button
              variant="primary"
              icon="sparkle"
              busy={busy === "GENERATE_JIRA"}
              disabled={!approved || backlogGenerated}
              data-testid="generate-jira"
              onClick={() => void onAction("GENERATE_JIRA")}
            >
              {backlogGenerated
                ? "Backlog generated"
                : "Generate from approved PRD"}
            </Button>
          </>
        }
      />

      {!approved ? (
        <Card className="approval-gate" data-testid="jira-approval-gate">
          <span className="approval-gate__icon">
            <Icon name="lock" size={28} />
          </span>
          <div>
            <div className="chip-row">
              <StatusChip label="Blocked" tone="danger" />
              <StatusChip label="Human review required" tone="warning" />
            </div>
            <h2>Approve the PRD before generating Jira items</h2>
            <p>
              Resolve critical findings, review version {project.version}, and
              approve it first. This keeps the backlog tied to the approved PRD.
            </p>
            <ul>
              <li>
                <Icon name="check" />
                PRD available
              </li>
              <li>
                <Icon name={criticalCount ? "warning" : "check"} />
                {criticalCount} critical finding
                {criticalCount === 1 ? "" : "s"} open
              </li>
              <li>
                <Icon name="close" />
                Human approval incomplete
              </li>
            </ul>
          </div>
          <div>
            {canApprove ? (
              <Button variant="primary" onClick={onApprove}>
                Approve this version
              </Button>
            ) : null}
            <Button onClick={() => onNavigate("quality-review")}>
              Review findings
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <div className="jira-summary">
            <Card>
              <span className="metric-icon metric-icon--navy">
                <Icon name="layers" />
              </span>
              <div>
                <strong>{epics.length}</strong>
                <small>Epics</small>
              </div>
            </Card>
            <Card>
              <span className="metric-icon metric-icon--blue">
                <Icon name="clipboard" />
              </span>
              <div>
                <strong>
                  {project.jira.filter((item) => item.type === "Story").length}
                </strong>
                <small>Stories</small>
              </div>
            </Card>
            <Card>
              <span className="metric-icon metric-icon--teal">
                <Icon name="link" />
              </span>
              <div>
                <strong>100%</strong>
                <small>Requirement links</small>
              </div>
            </Card>
            <Card>
              <span className="metric-icon metric-icon--coral">
                <Icon name="user" />
              </span>
              <div>
                <strong>
                  {approvedItems} / {project.jira.length}
                </strong>
                <small>Items approved</small>
              </div>
            </Card>
          </div>

          <div className="jira-banner">
            <div>
              <Icon name="check" size={18} />
              <span>
                <strong>Generated from PRD v{project.version}</strong> ·
                Parent-first ordering validated · All items labelled for human
                review
              </span>
            </div>
            <StatusChip label="Draft backlog" tone="warning" />
          </div>

          <Card className="jira-workspace" data-testid="jira-backlog">
            <div className="jira-toolbar">
              <div className="segmented">
                <button
                  type="button"
                  className={view === "hierarchy" ? "active" : ""}
                  onClick={() => setView("hierarchy")}
                >
                  <Icon name="layers" size={15} />
                  Hierarchy
                </button>
                <button
                  type="button"
                  className={view === "table" ? "active" : ""}
                  onClick={() => setView("table")}
                >
                  <Icon name="activity" size={15} />
                  Table
                </button>
              </div>
              <div>
                <label className="search-field">
                  <Icon name="search" size={15} />
                  <input
                    aria-label="Search backlog"
                    placeholder="Search work items"
                  />
                </label>
                <Button variant="quiet" icon="filter">
                  Filter
                </Button>
              </div>
            </div>
            {view === "hierarchy" ? (
              <div className="jira-hierarchy">
                {epics.map((epic) => (
                  <section className="epic-group" key={epic.id}>
                    <header>
                      <span className="jira-type jira-type--epic">
                        <Icon name="layers" size={14} />
                        Epic
                      </span>
                      <div>
                        <strong>{epic.summary}</strong>
                        <small>
                          {epic.id} ·{" "}
                          {
                            project.jira.filter(
                              (item) => item.parent === epic.id,
                            ).length
                          }{" "}
                          stories
                        </small>
                      </div>
                      <StatusChip label="Draft" tone="info" />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Copy ${epic.summary}`}
                        onClick={() => void copyText(epic.id, storyText(epic))}
                      >
                        <Icon
                          name={copied === epic.id ? "check" : "copy"}
                          size={16}
                        />
                      </button>
                    </header>
                    <div className="story-list">
                      {project.jira
                        .filter((item) => item.parent === epic.id)
                        .map((story) => (
                          <article
                            className={`story-card ${expanded === story.id ? "story-card--expanded" : ""}`}
                            key={story.id}
                          >
                            <button
                              type="button"
                              className="story-card__summary"
                              aria-expanded={expanded === story.id}
                              onClick={() =>
                                setExpanded(
                                  expanded === story.id ? null : story.id,
                                )
                              }
                            >
                              <Icon
                                name={
                                  expanded === story.id
                                    ? "chevron-down"
                                    : "chevron-right"
                                }
                                size={16}
                              />
                              <span className="jira-type jira-type--story">
                                <Icon name="clipboard" size={13} />
                                Story
                              </span>
                              <span>
                                <strong>{story.summary}</strong>
                                <small>
                                  {story.id} · {story.priority}
                                </small>
                              </span>
                              <span className="chip-row">
                                <StatusChip
                                  label={story.reviewStatus ?? "Draft"}
                                  tone="info"
                                />
                                <StatusChip
                                  label={story.approvalStatus ?? "Not approved"}
                                />
                              </span>
                            </button>
                            {expanded === story.id ? (
                              <div className="story-card__detail">
                                <div className="story-description">
                                  <h4>Description</h4>
                                  <p>
                                    Implements {story.summary.toLowerCase()}{" "}
                                    from the approved PRD.
                                  </p>
                                  <h4>Acceptance criteria</h4>
                                  <ul>
                                    {story.criteria.map((criterion) => (
                                      <li key={criterion}>
                                        <Icon name="check" size={14} />
                                        {criterion}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                                <aside>
                                  <div>
                                    <small>Source requirements</small>
                                    {story.requirementIds.map((id) => (
                                      <button
                                        type="button"
                                        className="text-link"
                                        key={id}
                                        onClick={() =>
                                          onNavigate("prd-workspace")
                                        }
                                      >
                                        {id}
                                        <Icon name="external" size={11} />
                                      </button>
                                    ))}
                                  </div>
                                  <div>
                                    <small>Labels</small>
                                    <span className="label-stack">
                                      {story.labels.map((label) => (
                                        <code key={label}>{label}</code>
                                      ))}
                                    </span>
                                  </div>
                                  <Button
                                    className="button--full"
                                    icon={
                                      copied === story.id ? "check" : "copy"
                                    }
                                    onClick={() =>
                                      void copyText(story.id, storyText(story))
                                    }
                                  >
                                    {copied === story.id
                                      ? "Copied"
                                      : "Copy story"}
                                  </Button>
                                </aside>
                              </div>
                            ) : null}
                          </article>
                        ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>External ID</th>
                      <th>Summary</th>
                      <th>Parent</th>
                      <th>Priority</th>
                      <th>Review</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.jira.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span
                            className={`jira-type jira-type--${item.type.toLowerCase()}`}
                          >
                            {item.type}
                          </span>
                        </td>
                        <td>
                          <code>{item.id}</code>
                        </td>
                        <td>
                          <strong>{item.summary}</strong>
                        </td>
                        <td>{item.parent ?? "None"}</td>
                        <td>{item.priority}</td>
                        <td>
                          <StatusChip
                            label={item.reviewStatus ?? "Draft"}
                            tone="info"
                          />
                        </td>
                        <td>
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`Copy ${item.id}`}
                            onClick={() =>
                              void copyText(item.id, storyText(item))
                            }
                          >
                            <Icon
                              name={copied === item.id ? "check" : "copy"}
                              size={15}
                            />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="jira-delivery">
            <div>
              <span className="section-icon">
                <Icon name="shield" />
              </span>
              <div>
                <h2>Validate before delivery</h2>
                <p>
                  Dry run checks field mapping, parent relationships, ADF
                  payloads, and configuration without writing to Jira.
                </p>
              </div>
            </div>
            <div>
              <StatusChip
                label="Jira write disabled"
                tone="neutral"
                icon="lock"
              />
              <Button
                icon="activity"
                busy={busy === "JIRA_DRY_RUN"}
                disabled={dryRunPassed || busy !== null}
                data-testid="jira-dry-run"
                onClick={() => void onAction("JIRA_DRY_RUN", { confirm: true })}
              >
                {dryRunPassed ? "Dry run passed" : "Run Jira dry run"}
              </Button>
              <a
                className="button button--primary"
                href={`/api/projects/${encodeURIComponent(project.id)}/exports/jira-csv`}
                data-testid="download-jira-csv"
                download
              >
                <Icon name="download" size={16} />
                Download CSV
              </a>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

const exportItems = [
  {
    kind: "prd-markdown",
    title: `${artifactLabel} in Markdown`,
    description: "Portable, readable source document",
    format: "MD",
    group: artifactLabel,
  },
  {
    kind: "prd-docx",
    title: `${artifactLabel} in DOCX`,
    description: "Review-ready document with source appendix",
    format: "DOCX",
    group: artifactLabel,
  },
  {
    kind: "prd-html",
    title: `Print-friendly ${artifactLabel}`,
    description: "Accessible HTML for browser or PDF print",
    format: "HTML",
    group: artifactLabel,
  },
  {
    kind: "canonical-json",
    title: `Structured ${artifactLabel} JSON`,
    description: `Structured ${artifactLabel} data file`,
    format: "JSON",
    group: "DATA",
  },
  {
    kind: "traceability-csv",
    title: "Requirement traceability",
    description: "Requirement-to-source mapping",
    format: "CSV",
    group: "DATA",
  },
  {
    kind: "technical-annex-markdown",
    title: "Technical requirements annex",
    description:
      "BRD-derived systems, integrations, controls, acceptance criteria, and exact source links",
    format: "MD",
    group: "TECHNICAL",
  },
  {
    kind: "jira-csv",
    title: "Jira import CSV",
    description: "Jira import ordered by epic and story",
    format: "CSV",
    group: "JIRA",
  },
  {
    kind: "jira-api-json",
    title: "Jira API payload",
    description: "ADF-formatted issue payload preview",
    format: "JSON",
    group: "JIRA",
  },
  {
    kind: "quality-json",
    title: "Quality report data",
    description: "Metrics, calculations, and findings",
    format: "JSON",
    group: "ASSURANCE",
  },
  {
    kind: "quality-html",
    title: "Readable quality report",
    description: "Human-readable review package",
    format: "HTML",
    group: "ASSURANCE",
  },
  {
    kind: "audit-json",
    title: "Audit history",
    description: "Workflow events and correlation IDs",
    format: "JSON",
    group: "ASSURANCE",
  },
  {
    kind: "run-metrics-csv",
    title: "Run metrics",
    description: "Token, cost, latency, and outcome data",
    format: "CSV",
    group: "ASSURANCE",
  },
];

function ExportsScreen({ project, onNavigate }: ScreenProps) {
  const [query, setQuery] = useState("");
  const visible = exportItems.filter(
    (item) =>
      (downstreamDeliveryEnabled || item.group !== "JIRA") &&
      (downstreamDeliveryEnabled ||
        !["canonical-json", "quality-json"].includes(item.kind)) &&
      `${item.title} ${item.description} ${item.group}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="screen" data-testid="exports-screen">
      <ScreenHeader
        eyebrow="Deliver · Downloads"
        title="Exports"
        description={`Download files generated from the same signed-off ${artifactLabel} version.`}
        actions={
          <Button icon="history" onClick={() => onNavigate("run-history")}>
            View export history
          </Button>
        }
      />
      <Card className="export-hero">
        <div className="export-hero__icon">
          <Icon name="archive" size={26} />
        </div>
        <div>
          <div className="chip-row">
            <StatusChip
              label={`${artifactLabel} v${project.version}`}
              tone="info"
            />
            <StatusChip label={project.approval} />
            <StatusChip label="Schema v1.0" tone="neutral" />
          </div>
          <h2>BAU handover package</h2>
          <p>
            {project.name}: signed-off document, traceability, quality review,
            audit history, and run metrics from one canonical version.
          </p>
        </div>
        <Button
          variant="primary"
          icon="download"
          disabled={!project.currentExportApproval.allowed}
          title={
            project.currentExportApproval.allowed
              ? undefined
              : project.currentExportApproval.reason
          }
          onClick={() => {
            if (project.currentExportApproval.allowed) window.print();
          }}
        >
          Print export manifest
        </Button>
      </Card>
      {!project.currentExportApproval.allowed ? (
        <div
          className="inline-alert inline-alert--warning export-approval-lock"
          data-testid="export-approval-lock"
          role="status"
        >
          <Icon name="lock" size={17} />
          <div>
            <strong>Review and approve this version to download</strong>
            <p>{project.currentExportApproval.reason}</p>
            <Button
              variant="quiet"
              onClick={() =>
                onNavigate(project.hasPrd ? "quality-review" : "readiness")
              }
            >
              {project.hasPrd ? "Review current version" : "Continue discovery"}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="export-toolbar">
        <div>
          <h2>Available downloads</h2>
          <span>{visible.length} formats</span>
        </div>
        <label className="search-field">
          <Icon name="search" size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find an export"
            aria-label="Find an export"
          />
        </label>
      </div>
      <div className="export-list" data-testid="exports-list">
        {visible.map((item) => (
          <Card className="export-row" key={item.kind}>
            <span
              className={`export-format export-format--${item.format.toLowerCase()}`}
            >
              {item.format}
            </span>
            <div className="export-row__body">
              <span className="eyebrow">{item.group}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
            <div className="export-row__meta">
              <span>v{project.version}</span>
              <span>Generated on demand</span>
            </div>
            {project.currentExportApproval.allowed ? (
              <a
                className="icon-button"
                aria-label={`Download ${item.title}`}
                href={`/api/projects/${encodeURIComponent(project.id)}/exports/${item.kind}`}
                download
              >
                <Icon name="download" size={18} />
              </a>
            ) : (
              <button
                className="icon-button"
                type="button"
                disabled
                aria-label={`Download ${item.title}`}
                title={project.currentExportApproval.reason}
              >
                <Icon name="lock" size={18} />
              </button>
            )}
          </Card>
        ))}
      </div>
      {!visible.length ? (
        <EmptyState icon="search" title="No exports found">
          Try a broader search term.
        </EmptyState>
      ) : null}
      {downstreamDeliveryEnabled ? (
        <div className="inline-alert">
          <Icon name="info" size={17} />
          <div>
            <strong>Client Jira configurations vary</strong>
            <p>
              Confirm field names, issue types, allowed values, and hierarchy
              mapping before using a CSV or API payload in a client environment.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RunHistoryScreen({ project, busy, onStartNewVersion }: ScreenProps) {
  const [run, setRun] = useState<RunItem | null>(project.runs[0] ?? null);
  const tokenTotal = project.runs.reduce(
    (total, item) => total + Number(item.tokens.replaceAll(",", "")),
    0,
  );
  const latencies = project.runs
    .map((item) => Number.parseFloat(item.duration))
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
  const medianLatency = latencies.length
    ? (latencies[Math.floor(latencies.length / 2)] ?? 0)
    : 0;
  const costTotal = project.runs.reduce(
    (total, item) => total + Number(item.cost.replace("$", "")),
    0,
  );
  const completedRuns = project.runs.filter(
    (item) => item.status === "Completed",
  ).length;
  return (
    <div className="screen" data-testid="run-history-screen">
      <ScreenHeader
        eyebrow="System · Observability"
        title="Run history & metrics"
        description="Review saved BRD versions, section changes, feedback, and workflow metrics."
        actions={
          <>
            <Button
              icon="plus"
              onClick={onStartNewVersion}
              disabled={!project.hasPrd || Boolean(busy)}
              title={
                !project.hasPrd
                  ? "Complete the current intake and draft before starting another version."
                  : undefined
              }
              data-testid="start-new-version"
            >
              Start new version
            </Button>
            <Button
              icon="download"
              disabled={!project.currentExportApproval.allowed}
              title={
                project.currentExportApproval.allowed
                  ? undefined
                  : project.currentExportApproval.reason
              }
              onClick={() => {
                if (!project.currentExportApproval.allowed) return;
                window.location.href = `/api/projects/${encodeURIComponent(project.id)}/exports/run-metrics-csv`;
              }}
            >
              Download metrics
            </Button>
          </>
        }
      />
      {!project.currentExportApproval.allowed ? (
        <p
          className="export-download-reason"
          data-testid="metrics-approval-lock"
        >
          {project.currentExportApproval.reason} You can inspect saved drafts
          and metrics here.
        </p>
      ) : null}
      <section
        className="metric-grid metric-grid--four"
        data-testid="metrics-dashboard"
      >
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--navy">
            <Icon name="activity" />
          </span>
          <div>
            <small>Recorded model runs</small>
            <strong>{project.runs.length}</strong>
            <p>
              <span className="text-success">{completedRuns} completed</span> ·{" "}
              {project.runs.length - completedRuns} need review
            </p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--teal">
            <Icon name="code" />
          </span>
          <div>
            <small>Total tokens</small>
            <strong>{tokenTotal.toLocaleString()}</strong>
            <p>Across recorded provider calls</p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--blue">
            <Icon name="clock" />
          </span>
          <div>
            <small>Median latency</small>
            <strong>{medianLatency.toFixed(1)} s</strong>
            <p>{latencies.length} measured model runs</p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--coral">
            <Icon name="archive" />
          </span>
          <div>
            <small>Estimated model cost</small>
            <strong>${costTotal.toFixed(3)}</strong>
            <p>
              {project.mode === "Demo mode"
                ? "Configured model pricing"
                : "Provider-estimated usage"}
            </p>
          </div>
        </Card>
      </section>

      <VersionHistory
        versions={project.prdVersions}
        feedback={project.draftFeedback}
        archives={project.intakeArchives}
      />

      <div className="observability-grid">
        <Card className="runs-card">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">EXECUTION LOG</p>
              <h2>Recent runs</h2>
            </div>
            <StatusChip
              label="No raw source text logged"
              tone="success"
              icon="shield"
            />
          </div>
          <div className="table-scroll">
            <table className="data-table run-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Operation</th>
                  <th>Model</th>
                  <th>Latency</th>
                  <th>Tokens</th>
                  <th>Cost</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {project.runs.map((item) => (
                  <tr
                    key={item.id}
                    className={run?.id === item.id ? "selected" : ""}
                  >
                    <td>
                      <button
                        type="button"
                        className="run-select"
                        aria-label={`Inspect ${item.id}`}
                        onClick={() => setRun(item)}
                      >
                        <code>{item.id}</code>
                        <small>{item.timestamp}</small>
                      </button>
                    </td>
                    <td>
                      <strong>{item.operation}</strong>
                    </td>
                    <td>{item.model}</td>
                    <td>{item.duration}</td>
                    <td>{item.tokens}</td>
                    <td>{item.cost}</td>
                    <td>
                      <StatusChip label={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="run-detail">
          {run ? (
            <>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">RUN DETAIL</p>
                  <h2>{run.id}</h2>
                </div>
                <StatusChip label={run.status} />
              </div>
              <dl className="detail-list">
                <div>
                  <dt>Operation</dt>
                  <dd>{run.operation}</dd>
                </div>
                <div>
                  <dt>Started</dt>
                  <dd>{run.timestamp}</dd>
                </div>
                <div>
                  <dt>Provider</dt>
                  <dd>{run.model}</dd>
                </div>
                <div>
                  <dt>Workflow step</dt>
                  <dd>{run.step ?? run.operation}</dd>
                </div>
                <div>
                  <dt>Latency</dt>
                  <dd>{run.duration}</dd>
                </div>
                <div>
                  <dt>Token usage</dt>
                  <dd>{run.tokens}</dd>
                </div>
                <div>
                  <dt>Estimated cost</dt>
                  <dd>{run.cost}</dd>
                </div>
                <div>
                  <dt>Call ID</dt>
                  <dd>{run.id}</dd>
                </div>
              </dl>
              <div className="inline-alert inline-alert--success">
                <Icon name="check" size={16} />
                <div>
                  <strong>Bounded execution</strong>
                  <p>Completed successfully.</p>
                </div>
              </div>
            </>
          ) : (
            <EmptyState icon="activity" title="Select a run">
              Choose a row to inspect its auditable metadata.
            </EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}

function SettingsScreen({
  project,
  busy,
  onAction,
  persona,
}: ScreenProps & { persona: string }) {
  const [jiraEnabled] = useState(false);
  const liveMode = project.mode === "Live-model mode";
  const currentModel =
    project.runs.find((run) => run.status === "Completed")?.model ??
    (liveMode ? "Configured OpenAI model" : "Deterministic fixture model");
  return (
    <div className="screen" data-testid="settings-screen">
      <ScreenHeader
        eyebrow="System · Configuration"
        title="Settings"
        description="Current model access, data handling, templates, and review configuration."
      />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          <button type="button" className="active">
            <Icon name="sparkle" />
            Model & mode
          </button>
          {downstreamDeliveryEnabled ? (
            <button type="button">
              <Icon name="jira" />
              Jira connection
            </button>
          ) : null}
          <button type="button">
            <Icon name="user" />
            Demo access
          </button>
          <button type="button">
            <Icon name="shield" />
            Security & privacy
          </button>
          <button type="button">
            <Icon name="code" />
            Templates & profiles
          </button>
        </nav>
        <div className="settings-main">
          <Card className="settings-section">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="sparkle" />
              </span>
              <div>
                <h2>Model mode</h2>
                <p>Execution mode is controlled by the server configuration.</p>
              </div>
              <StatusChip label={project.mode} tone="teal" />
            </div>
            <div className="choice-cards">
              <label
                className={`choice-card ${!liveMode ? "choice-card--selected" : ""}`}
              >
                <input type="radio" name="mode" checked={!liveMode} readOnly />
                <span className="choice-card__icon">
                  <Icon name="shield" />
                </span>
                <span>
                  <strong>Demo mode</strong>
                  <small>Deterministic fixtures, no external model calls</small>
                </span>
                <StatusChip
                  label={!liveMode ? "Active" : "Available"}
                  tone={!liveMode ? "success" : "neutral"}
                />
              </label>
              <label
                className={`choice-card ${liveMode ? "choice-card--selected" : ""}`}
              >
                <input type="radio" name="mode" checked={liveMode} readOnly />
                <span className="choice-card__icon">
                  <Icon name="sparkle" />
                </span>
                <span>
                  <strong>Live-model mode</strong>
                  <small>Requires a server-side provider key</small>
                </span>
                <StatusChip
                  label={liveMode ? "Active" : "Not configured"}
                  tone={liveMode ? "success" : "neutral"}
                />
              </label>
            </div>
            <div className="field-grid">
              <label className="field">
                <span>Provider</span>
                <select disabled>
                  <option>{liveMode ? "OpenAI" : "Demo provider"}</option>
                </select>
              </label>
              <label className="field">
                <span>Model</span>
                <input value={currentModel} readOnly />
              </label>
            </div>
          </Card>
          {downstreamDeliveryEnabled ? (
            <Card className="settings-section">
              <div className="section-heading">
                <span className="section-icon">
                  <Icon name="jira" />
                </span>
                <div>
                  <h2>Jira connection</h2>
                  <p>
                    Generic export and dry-run remain available without
                    credentials.
                  </p>
                </div>
                <StatusChip
                  label="Jira write disabled"
                  tone="neutral"
                  icon="lock"
                />
              </div>
              <div className="settings-status">
                <span className="settings-status__icon">
                  <Icon name="lock" size={22} />
                </span>
                <div>
                  <strong>External publication is off</strong>
                  <p>
                    A live Jira connection requires server-side credentials, an
                    approved {artifactLabel}, enabled configuration, and a
                    second explicit confirmation immediately before writing.
                  </p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={jiraEnabled}
                    readOnly
                    aria-label="Enable Jira publication"
                  />
                  <span />
                </label>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>Jira deployment</span>
                  <select disabled>
                    <option>Not configured</option>
                    <option>Jira Cloud</option>
                  </select>
                </label>
                <label className="field">
                  <span>Project key</span>
                  <input value="ALTA" readOnly />
                </label>
              </div>
            </Card>
          ) : null}
          <Card className="settings-section">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="user" />
              </span>
              <div>
                <h2>Demo persona</h2>
                <p>
                  Demonstrates workflow permissions only; this is not production
                  security.
                </p>
              </div>
              <StatusChip label={persona} tone="info" />
            </div>
            <div className="persona-grid">
              {personas.map((item) => (
                <div className={item === persona ? "active" : ""} key={item}>
                  <span className="avatar">
                    {item
                      .split(" ")
                      .map((word) => word[0])
                      .join("")
                      .slice(0, 2)}
                  </span>
                  <span>
                    <strong>{item}</strong>
                    <small>
                      {item === "Business Analyst"
                        ? "Generate and edit"
                        : item === "Product Owner"
                          ? "Approve business requirements"
                          : item === "Architect"
                            ? "Review architecture"
                            : item.startsWith("Risk")
                              ? "Review controls"
                              : "Configure services"}
                    </small>
                  </span>
                  {item === persona ? <Icon name="check" size={16} /> : null}
                </div>
              ))}
            </div>
            <div className="inline-alert">
              <Icon name="info" size={17} />
              <div>
                <strong>Production identity requirements</strong>
                <p>
                  Enterprise SSO, authoritative identity, and enforced RBAC are
                  required before production use.
                </p>
              </div>
            </div>
          </Card>
          <Card className="danger-zone">
            <div>
              <span className="section-icon section-icon--danger">
                <Icon name="refresh" />
              </span>
              <div>
                <h2>Reset demo workspace</h2>
                <p>
                  Restore the starter project and remove local workflow changes.
                </p>
              </div>
            </div>
            <Button
              variant="danger"
              busy={busy === "RESET_DEMO"}
              onClick={() => {
                if (
                  window.confirm(
                    "Reset the demo workspace to its seeded state?",
                  )
                )
                  void onAction("RESET_DEMO");
              }}
            >
              Reset demo
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
