"use client";

import {
  CURRENT_ACTOR_ROLES,
  canSignOffRequirements,
  isActorRole,
} from "@/lib/bbva-roles";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/icons";
import { AnalysisDocumentPreview } from "@/components/AnalysisDocumentPreview";
import { DemoResetDialog } from "@/components/DemoResetDialog";
import { HumanFindingDecision } from "@/components/HumanFindingDecision";
import {
  nextWorkflowAction,
  nextWorkflowActionLabel,
} from "@/lib/workflow/next-action";
import { evaluatePrdApproval } from "@/lib/workflow/approval-policy";
import { matchingExports } from "@/lib/ux/export-catalogue";
import { isPreparedBrdExample } from "@/lib/workflow/prepared-example-identity";
import { currentDemoSourceFilename } from "@/lib/ux/demo-source-files";
import { deterministicReviewFindingInLanguage } from "@/lib/workflow/operation-narrative-language";
import { AgentTranslation } from "@/components/AgentTranslation";
import { OperationMessage } from "@/components/OperationMessage";
import { BbvaLogo } from "@/components/BbvaLogo";
import { DemoSessionMenu } from "@/components/demo-access";
import { displayMetadata } from "@/lib/ux/display-metadata";
import { ClarificationComposer } from "@/components/ClarificationComposer";
import { ClarificationBatchReview } from "@/components/ClarificationBatchReview";
import { IntakeBlockerReview } from "@/components/IntakeBlockerReview";
import { RequirementDraftEditor } from "@/components/RequirementDraftEditor";
import { StartVersionDialog } from "@/components/StartVersionDialog";
import { DraftFeedbackForm } from "@/components/DraftFeedbackForm";
import { StakeholderChecklist } from "@/components/StakeholderChecklist";
import { VersionChanges, VersionHistory } from "@/components/VersionHistory";
import { GuidedOnboarding } from "@/components/GuidedOnboarding";
import { SourcesTraceability } from "@/components/SourcesTraceability";
import { QualityActions } from "@/components/QualityActions";
import { WorkflowProgress } from "@/components/WorkflowProgress";
import { SdlcProcessMap } from "@/components/sdlc/SdlcProcessMap";
import { sdlcWorkspaceDestination } from "@/lib/ux/sdlc-navigation";
import {
  workspaceStageDestination,
  workspaceStageSelection,
  type WorkspaceStage,
} from "@/lib/ux/workspace-navigation";
import { ExperiencePhases } from "@/components/ExperiencePhases";
import {
  PresentationGuide,
  usePresentationGuide,
} from "@/components/PresentationGuide";
import { presentationStepForView } from "@/lib/ux/presentation-guide";
import { experiencePhase, phaseLabel } from "@/lib/ux/experience-phases";
import { useModalFocus } from "@/components/use-modal-focus";
import {
  WorkspaceStateSchema,
  type WorkspaceState,
} from "@/lib/ux/workspace-schema";
import type { TraceabilityTarget } from "@/lib/ux/traceability";
import {
  InterfaceLanguageProvider,
  InterfaceLanguageSwitch,
  useInterfaceLanguage,
  useInterfaceText,
  getInterfaceLanguage,
} from "@/components/InterfaceLanguage";
import {
  artifactLabel,
  downstreamDeliveryEnabled,
  visibleArtifactTitle,
  visibleSectionTitle,
} from "@/lib/product-scope";
import {
  DraftFeedbackSchema,
  ClarificationBatchSuggestionResultSchema,
  type ClarificationBatchSuggestionResult,
  type ClarificationBatchApply,
  CanonicalProjectSchema,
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
  | "sdlc"
  | "project-setup"
  | "sources"
  | "traceability"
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
  | "REQUEST_HUMAN_REVIEW"
  | "SAVE_PRD"
  | "APPROVE_PRD"
  | "GENERATE_JIRA"
  | "JIRA_DRY_RUN"
  | "OVERRIDE_BLOCKER"
  | "RESOLVE_INTAKE_BLOCKER"
  | "RESET_DEMO"
  | "START_NEW_VERSION"
  | "SET_DOCUMENT_LANGUAGE";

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
  demoShortcutsEnabled: boolean;
  liveModelMissingKey: boolean;
  canonical: CanonicalProject | null;
  workspace: WorkspaceState | null;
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
    owner: "Risk Control Assurer",
    status: "Deferred",
  },
  {
    id: "CLR-003",
    severity: "Recommended",
    title: "What service targets apply during the pilot?",
    detail:
      "Availability, dossier retrieval time, recovery, and manual-case response targets need named owners.",
    owner: "Solutions Architect",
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
  { id: "sdlc", label: "SDLC process", icon: "layers" },
  {
    id: "project-setup",
    label: "Project setup",
    icon: "folder",
    section: "Ideation & definition",
  },
  { id: "sources", label: "Sources", icon: "file" },
  { id: "traceability", label: "Sources & Traceability", icon: "layers" },
  { id: "readiness", label: "Readiness", icon: "activity" },
  {
    id: "prd-workspace",
    label: `${artifactLabel} workspace`,
    icon: "clipboard",
    section: "Requirements generation & review",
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
  demoShortcutsEnabled: false,
  liveModelMissingKey: false,
  canonical: null,
  workspace: null,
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
      citations: ["SRC-001 / chunk 3", "SRC-002 / chunk 5"],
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
        "Product Owner resolves whether the 30-day dossier window or 24-hour operations threshold controls reuse.",
      ],
      citations: [
        "SRC-001 / chunk 6",
        "SRC-002 / chunk 8",
        "SRC-003 / chunk 4",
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
      citations: ["SRC-002 / chunk 10", "SRC-003 / chunk 7"],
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
      citations: ["SRC-002 / chunk 12", "SRC-003 / chunk 9"],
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

const personas = CURRENT_ACTOR_ROLES;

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
  "sme-digital-onboarding-reference-brd.md",
  "sme-digital-onboarding-quality-guide.md",
  "sme-digital-onboarding-domain-glossary.md",
  "sme-digital-onboarding-control-references.md",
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
      "Routes each step, records run state, and keeps final human sign-off mandatory.",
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
  const validatedCanonical = CanonicalProjectSchema.safeParse(
    Object.fromEntries(
      Object.keys(CanonicalProjectSchema.shape)
        .filter((key) => key in project)
        .map((key) => [key, project[key]]),
    ),
  );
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
          ? "Risk Control Assurer"
          : /architecture|technical|performance|nfr|integration|system/i.test(
                affectedSection,
              )
            ? "Solutions Architect"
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
                return `${readString(sourceReference, ["documentId"], "Source")} / ${readString(sourceReference, ["chunkId"], "chunk")}`;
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
    demoShortcutsEnabled:
      asRecord(project.runtime).demoShortcutsEnabled === true,
    liveModelMissingKey: asRecord(project.runtime).liveModelMissingKey === true,
    canonical: validatedCanonical.success ? validatedCanonical.data : null,
    workspace: WorkspaceStateSchema.safeParse(project.workspace).data ?? null,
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
      noteValue(metadataNotes, "Named requirements reviewer") ??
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
  const status = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/not approved|no aprobad|sin aproba|pending|pendiente/.test(status))
    return "warning";
  if (
    /critical|critico|blocked|bloquead|conflict|error|failed|fallid/.test(
      status,
    )
  )
    return "danger";
  if (
    /approved|aprobad|pass|complete|complet|source-backed|con respaldo|resolved|resuelt/.test(
      status,
    )
  )
    return "success";
  if (
    /high|alto|attention|atencion|inferred|inferid|review|revisi|draft|borrador|deferred|aplazad/.test(
      status,
    )
  )
    return "warning";
  if (/demo|live-model|modelo real|in progress|en curso/.test(status))
    return "info";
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
  approvalRequirements?: boolean;
  openDecision?: boolean;
  findingId?: string;
  requirementId?: string;
  questionId?: string;
  sectionId?: string;
  sourceId?: string;
  chunkId?: string;
  stakeholderId?: string;
  blockerId?: string;
}

type Operation =
  | ActionName
  | "SOURCE_UPLOAD"
  | "PROJECT_CREATE"
  | "STAKEHOLDER_SAVE"
  | "FEEDBACK_SAVE"
  | "CLARIFICATION_SUGGEST_BATCH"
  | "CLARIFICATION_BATCH"
  | "REVIEW_AND_FIX"
  | "OPEN_APPROVAL"
  | null;

export function SpecBuilderApp() {
  return (
    <InterfaceLanguageProvider>
      <SpecBuilderWorkspace />
    </InterfaceLanguageProvider>
  );
}

function SpecBuilderWorkspace() {
  const ui = useInterfaceText();
  const { language } = useInterfaceLanguage();
  const presentation = usePresentationGuide();
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [selectedWorkflowStep, setSelectedWorkflowStep] = useState<
    number | null
  >(null);
  const [selectedWorkspaceStage, setSelectedWorkspaceStage] = useState<
    string | null
  >(null);
  const [project, setProject] = useState<DemoProject>(demoProject);
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<Operation>(null);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | null>(null);
  const [persona, setPersona] = useState("App Owner");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [reviewAndFixBusy, setReviewAndFixBusy] = useState(false);
  const reviewAndFixLock = useRef(false);
  const [startVersionOpen, setStartVersionOpen] = useState(false);
  const [languageVersionRequested, setLanguageVersionRequested] =
    useState(false);

  useEffect(() => {
    let cancelled = false;
    const requestedProject =
      new URLSearchParams(window.location.search).get("project")?.trim() ||
      "demo";
    const requestedView = new URLSearchParams(window.location.search).get(
      "view",
    );
    // Read the client URL after hydration, independently of project loading.
    const initialNavigationFrame = requestAnimationFrame(() => {
      if (!cancelled && navigation.some((item) => item.id === requestedView))
        setActiveView(requestedView as View);
    });
    requestProject(requestedProject)
      .then((body) => {
        if (cancelled) return;
        setSelectedWorkspaceStage(
          new URLSearchParams(window.location.search).get("stage"),
        );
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
      cancelAnimationFrame(initialNavigationFrame);
    };
  }, []);

  async function runAction(
    action: ActionName,
    payload: Record<string, unknown> = {},
    onUpdated?: (updated: DemoProject) => void,
  ) {
    if (
      project.liveModelMissingKey &&
      project.mode === "Live-model mode" &&
      [
        "RUN_READINESS",
        "GENERATE_PRD",
        "RUN_REVIEW",
        "APPLY_REVISION",
      ].includes(action)
    ) {
      setError(
        ui(
          "Live AI is selected, but the server has no API key. Set OPENAI_API_KEY on the server, or restart with DEMO_MODE=true for offline examples. AI actions are unavailable until then.",
        ),
      );
      return false;
    }
    setOperation(action);
    setError(null);
    setNotice(null);
    try {
      const actionPayload = [
        "SAVE_PRD",
        "APPROVE_PRD",
        "OVERRIDE_BLOCKER",
      ].includes(action)
        ? {
            ...payload,
            actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
            actorDisplayName:
              typeof payload.actorDisplayName === "string"
                ? payload.actorDisplayName
                : persona,
            ...(["APPROVE_PRD", "OVERRIDE_BLOCKER"].includes(action)
              ? { actorRole: persona }
              : {}),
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
          body: JSON.stringify({
            action,
            payload: [
              "RUN_READINESS",
              "GENERATE_PRD",
              "RUN_REVIEW",
              "APPLY_REVISION",
              "GENERATE_JIRA",
              "ANSWER_CLARIFICATION",
              "RESOLVE_INTAKE_BLOCKER",
            ].includes(action)
              ? {
                  ...actionPayload,
                  responseLanguage:
                    getInterfaceLanguage() === "es" ? "Spanish" : "English",
                }
              : actionPayload,
          }),
        },
      );
      const body = (await response.json()) as ApiEnvelope;
      if (!response.ok)
        throw new Error(apiMessage(body, `${actionLabel(action)} failed.`));
      const updatedProject = normalizeProject(body);
      setProject(updatedProject);
      onUpdated?.(updatedProject);
      setCorrelationId(body.correlationId ?? null);
      setNotice(
        action === "SET_DOCUMENT_LANGUAGE"
          ? "The next BRD will be generated in the selected language."
          : action === "REQUEST_HUMAN_REVIEW"
            ? "Quality findings reviewed. The document is ready for human review; no approval was recorded."
            : action === "OVERRIDE_BLOCKER" && updatedProject.hasPrd
              ? "Quality decision recorded. Review any remaining requirements before approval."
              : action === "APPLY_REVISION" &&
                  (project.canonical?.workflowRuns.at(-1)?.revisionCount ??
                    0) >= 2
                ? "The remaining findings are ready for a human decision. No additional AI revision was run."
                : action === "APPLY_REVISION" &&
                    updatedProject.state === "HUMAN_REVIEW"
                  ? updatedProject.findings.some(
                      (finding) => finding.status === "Open",
                    )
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
        navigate("readiness");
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
        setResetOpen(false);
        const location = new URL(window.location.href);
        location.searchParams.set("project", updatedProject.id);
        window.history.replaceState(null, "", location);
        navigate("dashboard");
        setNotice(
          "Demo example reset. Sources are ready to analyze; there is no draft or approval.",
        );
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

  async function suggestClarificationBatch(
    questionIds: string[],
    options?: { demoFixture?: boolean },
  ): Promise<ClarificationBatchSuggestionResult> {
    setOperation("CLARIFICATION_SUGGEST_BATCH");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/clarifications/suggest-batch`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            questionIds,
            ...options,
            outputLanguage:
              getInterfaceLanguage() === "es" ? "Spanish" : "English",
            responseLanguage:
              getInterfaceLanguage() === "es" ? "Spanish" : "English",
          }),
        },
      );
      const body = (await response.json()) as ApiEnvelope;
      setCorrelationId(body.correlationId ?? null);
      if (!response.ok)
        throw new Error(
          apiMessage(body, "The AI agent could not draft an answer."),
        );
      return ClarificationBatchSuggestionResultSchema.parse(body.data);
    } finally {
      setOperation(null);
    }
  }

  async function saveClarificationBatch(input: ClarificationBatchApply) {
    setOperation("CLARIFICATION_BATCH");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/clarifications/batch`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            ...input,
            actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
            actorDisplayName: persona,
          }),
        },
      );
      const body = (await response.json()) as ApiEnvelope;
      setCorrelationId(body.correlationId ?? null);
      if (!response.ok)
        throw new Error(apiMessage(body, "Your input could not be saved."));
      setProject(normalizeProject(body));
      setNotice(
        "Reviewed discovery decisions recorded. Remaining blockers still require their own resolution.",
      );
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your input could not be saved.",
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

  async function openBrd(preparedExample = false, showPresentation = false) {
    if (project.hasPrd && !preparedExample) {
      navigate("prd-workspace");
      return;
    }
    if (loading || operation) return;
    setOperation("PROJECT_CREATE");
    setError(null);
    try {
      const response = await fetch("/api/projects/examples/brd", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ language: getInterfaceLanguage() }),
      });
      const body = (await response.json()) as ApiEnvelope;
      if (!response.ok)
        throw new Error(
          apiMessage(body, "The example BRD could not be opened."),
        );
      const example = normalizeProject(body);
      window.location.assign(
        `/?project=${encodeURIComponent(example.id)}&view=${preparedExample ? "dashboard" : "prd-workspace"}${presentation.enabled || showPresentation ? "&presentation=1" : ""}`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The example BRD could not be opened.",
      );
    } finally {
      setOperation(null);
    }
  }

  async function openApproval() {
    if (operation || reviewAndFixLock.current) return;
    if (!isActorRole(persona) || !canSignOffRequirements(persona)) {
      setError(
        "Select App Owner or Product Owner to record requirements approval. This role only contributes to the review.",
      );
      return;
    }
    setError(null);
    setNotice(null);
    setOperation("OPEN_APPROVAL");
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
    } finally {
      setOperation(null);
    }
  }

  async function reviewAndApplySafeCorrections() {
    if (reviewAndFixLock.current || operation || !project.demoShortcutsEnabled)
      return;
    reviewAndFixLock.current = true;
    setReviewAndFixBusy(true);
    try {
      const result = { project };
      if (
        !project.hasQualityReport ||
        project.workspace?.quality.status === "provisional" ||
        (eligibleRevisionFindingIds(project.findings).length > 0 &&
          project.state !== "REVISION_REQUIRED")
      ) {
        if (
          !(await runAction("RUN_REVIEW", { demoFixture: true }, (updated) => {
            result.project = updated;
          }))
        )
          return;
      }
      const findingIds = eligibleRevisionFindingIds(result.project.findings);
      if (findingIds.length && result.project.state === "REVISION_REQUIRED") {
        if (
          !(await runAction(
            "APPLY_REVISION",
            {
              findingIds,
              demoFixture: true,
            },
            (updated) => {
              result.project = updated;
            },
          ))
        )
          return;
      }
      const humanFinding = result.project.findings.find(
        (finding) => finding.status === "Open" && finding.humanJudgmentRequired,
      );
      navigate(
        "quality-review",
        humanFinding ? { findingId: humanFinding.id, openDecision: true } : {},
      );
      setNotice(
        "Quality review complete. Review any remaining human decisions; no approval was recorded.",
      );
    } finally {
      reviewAndFixLock.current = false;
      setReviewAndFixBusy(false);
    }
  }

  function navigate(
    view: View,
    target: ReviewTarget = {},
    workflowStep: number | null = null,
    workspaceStage: WorkspaceStage | null = null,
  ) {
    setReviewTarget(target);
    setActiveView(view);
    setSelectedWorkflowStep(workflowStep);
    setSelectedWorkspaceStage(workspaceStage);
    setSidebarOpen(false);
    const location = new URL(window.location.href);
    location.searchParams.set("view", view);
    if (workspaceStage) location.searchParams.set("stage", workspaceStage);
    else location.searchParams.delete("stage");
    window.history.replaceState(null, "", location);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>("main")?.focus({
        preventScroll: true,
      });
      window.scrollTo(0, 0);
    });
  }

  function navigateEvidence(target: TraceabilityTarget) {
    if (target.kind === "source")
      navigate("sources", { sourceId: target.id, chunkId: target.chunkId });
    else if (target.kind === "requirement")
      navigate("prd-workspace", { requirementId: target.id });
    else if (target.kind === "section")
      navigate("prd-workspace", { sectionId: target.id });
    else if (target.kind === "question")
      navigate("readiness", {
        questionId: target.id,
        blockerId: project.intakeBlockers.find(
          (blocker) =>
            blocker.status === "Open" && blocker.questionId === target.id,
        )?.blockerId,
      });
    else if (target.kind === "stakeholder")
      navigate("readiness", { stakeholderId: target.id });
    else if (target.kind === "finding")
      navigate("quality-review", { findingId: target.id });
    else navigate("quality-review");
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
    const targetId = reviewTarget.approvalRequirements
      ? "quality-approval-requirements"
      : reviewTarget.blockerId
        ? `intake-blocker-${reviewTarget.blockerId}`
        : reviewTarget.findingId
          ? `finding-${reviewTarget.findingId}`
          : reviewTarget.requirementId
            ? `requirement-${reviewTarget.requirementId}`
            : reviewTarget.sectionId
              ? `prd-section-${reviewTarget.sectionId}`
              : reviewTarget.chunkId
                ? `source-chunk-${reviewTarget.chunkId}`
                : reviewTarget.stakeholderId
                  ? `stakeholder-${reviewTarget.stakeholderId}`
                  : null;
    if (!targetId) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (target instanceof HTMLDetailsElement) target.open = true;
      const resolution = target?.querySelector<HTMLDetailsElement>(
        ".intake-blocker__resolution",
      );
      if (resolution) resolution.open = true;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    });
  }, [activeView, reviewTarget]);

  const screenProps: ScreenProps = {
    project,
    operationError: error,
    onEvidenceNavigate: navigateEvidence,
    busy: reviewAndFixBusy ? "REVIEW_AND_FIX" : operation,
    onReviewAndFix: () => void reviewAndApplySafeCorrections(),
    onResetDemo: () => setResetOpen(true),
    onAction: runAction,
    onNavigate: navigate,
    onApprove: () => void openApproval(),
    onCreateProject: createProject,
    persona,
    reviewTarget,
    onSaveRecord: saveRecord,
    onSuggestClarificationBatch: suggestClarificationBatch,
    onSaveClarificationBatch: saveClarificationBatch,
    onStartNewVersion: () => {
      setError(null);
      setNotice(null);
      setLanguageVersionRequested(false);
      setStartVersionOpen(true);
    },
  };

  return (
    <div className="app-shell" data-testid="app-shell">
      <a className="skip-link" href="#workspace-main">
        {ui(" Skip to content ")}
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
          aria-label={ui("Close navigation")}
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="app-frame">
        <Topbar
          project={project}
          persona={persona}
          loading={loading}
          busy={Boolean(operation) || reviewAndFixBusy}
          approvalLoading={operation === "OPEN_APPROVAL"}
          onApprove={() => void openApproval()}
          onResetDemo={() => setResetOpen(true)}
          onMenu={() => setSidebarOpen(true)}
          onNew={() => navigate("project-setup")}
          onViewPrd={() => void openBrd()}
          onPersona={setPersona}
          presentationEnabled={presentation.enabled}
          onPresentation={() =>
            presentation.update({
              ...presentation,
              enabled: !presentation.enabled,
            })
          }
        />

        {!presentation.enabled && activeView !== "sdlc" ? (
          <WorkflowJourney
            activeView={activeView}
            selectedStep={selectedWorkflowStep}
            project={project}
            onNavigate={(view, step) => navigate(view, {}, step)}
          />
        ) : null}

        {(error || notice) && (
          <div
            className={`global-message ${error ? "global-message--error" : "global-message--success"}`}
            role={error ? "alert" : "status"}
            data-testid={error ? "workflow-error" : "workflow-notice"}
          >
            <Icon name={error ? "warning" : "check"} size={17} />
            <span>
              {error ? <OperationMessage message={error} /> : ui(notice || "")}
            </span>
            <button
              className="icon-button icon-button--compact"
              aria-label={ui("Dismiss message")}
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
          {activeView === "sdlc" ? (
            <div className="screen">
              <SdlcProcessMap
                product="spec-builder"
                locale={language}
                documentLabel={artifactLabel}
                onNavigate={(target) => {
                  const destination = sdlcWorkspaceDestination(
                    target,
                    project.hasPrd,
                  );
                  if (destination) navigate(destination);
                }}
              />
            </div>
          ) : loading ? (
            <WorkspaceSkeleton />
          ) : (
            <>
              {presentation.enabled ? (
                <PresentationGuide
                  language={language}
                  step={presentationStepForView(activeView, presentation.step)}
                  busy={loading || Boolean(operation)}
                  hasDocument={project.hasPrd}
                  onStep={(step) =>
                    presentation.update({ enabled: true, step })
                  }
                  onNavigate={navigate}
                  onExample={() => {
                    presentation.update({ enabled: true, step: 0 });
                    void openBrd(true);
                  }}
                  onExit={() =>
                    presentation.update({ ...presentation, enabled: false })
                  }
                />
              ) : (
                <ExperiencePhases
                  state={project.state}
                  hasDocument={project.hasPrd}
                  selectedView={activeView}
                  workspace={project.workspace}
                  operation={operation}
                  language={language}
                  onNavigate={(phase) =>
                    navigate(
                      phase === "definition"
                        ? "readiness"
                        : project.hasPrd
                          ? "prd-workspace"
                          : "readiness",
                    )
                  }
                />
              )}
              {activeView !== "project-setup" && !presentation.enabled ? (
                <div
                  className="saved-content-language"
                  data-testid="saved-content-language"
                >
                  <label>
                    {ui("Document language")}
                    {project.hasPrd ? (
                      <strong>
                        {ui(
                          project.canonical?.prd?.language === "Spanish"
                            ? "Spanish"
                            : "English",
                        )}
                      </strong>
                    ) : (
                      <select
                        value={project.outputLanguage}
                        disabled={Boolean(operation)}
                        data-testid="project-output-language"
                        onChange={(event) =>
                          void runAction("SET_DOCUMENT_LANGUAGE", {
                            outputLanguage: event.target.value,
                            actorDisplayName: persona,
                          })
                        }
                      >
                        <option value="English">{ui("English")}</option>
                        <option value="Spanish">{ui("Spanish")}</option>
                      </select>
                    )}
                  </label>
                  <span>
                    {ui(
                      "Document language is independent of the interface. Saved versions keep their original content.",
                    )}
                  </span>
                  {project.hasPrd &&
                  project.canonical?.prd?.language !==
                    project.outputLanguage ? (
                    <span>
                      {ui(
                        "Exports use the language of the saved document, even when the next version preference differs.",
                      )}
                    </span>
                  ) : null}
                  {project.hasPrd ? (
                    <button
                      className="button button--secondary"
                      type="button"
                      disabled={Boolean(operation)}
                      data-testid="create-language-version"
                      onClick={() => {
                        setError(null);
                        setLanguageVersionRequested(true);
                        setStartVersionOpen(true);
                      }}
                    >
                      {ui("Change language in a new version")}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {project.workspace &&
                activeView !== "project-setup" &&
                !presentation.enabled && (
                  <WorkflowProgress
                    workspace={project.workspace}
                    selectedStage={workspaceStageSelection(
                      activeView,
                      project.workspace.currentStage,
                      selectedWorkspaceStage,
                    )}
                    project={project.canonical ?? undefined}
                    language={language}
                    onNavigate={navigateEvidence}
                    onStage={(stage) =>
                      navigate(
                        workspaceStageDestination(stage, project.hasPrd),
                        {},
                        null,
                        stage,
                      )
                    }
                    onExport={() => navigate("exports")}
                  />
                )}
              {project.liveModelMissingKey &&
              project.mode === "Live-model mode" &&
              ["dashboard", "settings"].includes(activeView) ? (
                <div
                  className="notice notice--warning"
                  role="alert"
                  data-testid="missing-provider-notice"
                >
                  {ui(
                    "Live AI is selected, but the server has no API key. Set OPENAI_API_KEY on the server, or restart with DEMO_MODE=true for offline examples. AI actions are unavailable until then.",
                  )}
                </div>
              ) : null}
              {reviewAndFixBusy || operation === "OPEN_APPROVAL" ? (
                <p role="status" className="notice">
                  <span className="spinner" aria-hidden="true" />{" "}
                  {ui(
                    reviewAndFixBusy
                      ? "Reviewing and applying safe corrections… Human decisions remain pending."
                      : "Loading the latest version for approval…",
                  )}
                </p>
              ) : null}
              {activeView === "dashboard" && (
                <DashboardScreen {...screenProps} />
              )}
              {activeView === "project-setup" && (
                <GuidedOnboarding
                  language={language}
                  busy={operation}
                  onCreateProject={createProject}
                />
              )}
              {activeView === "sources" && (
                <SourcesScreen
                  key={`${project.id}-${reviewTarget.sourceId ?? ""}-${reviewTarget.chunkId ?? ""}`}
                  {...screenProps}
                  onAddSource={addSource}
                />
              )}
              {activeView === "traceability" && project.canonical && (
                <SourcesTraceability
                  canonicalProject={project.canonical}
                  language={language}
                  onNavigate={navigateEvidence}
                />
              )}
              {activeView === "readiness" && (
                <ReadinessScreen
                  key={`${project.id}-${reviewTarget.questionId ?? ""}-${reviewTarget.stakeholderId ?? ""}`}
                  {...screenProps}
                />
              )}
              {activeView === "prd-workspace" && (
                <PrdWorkspaceScreen
                  key={`${project.id}-${project.version}-${reviewTarget.requirementId ?? ""}-${reviewTarget.sectionId ?? ""}`}
                  {...screenProps}
                />
              )}
              {activeView === "quality-review" && (
                <QualityReviewScreen
                  key={`${project.id}-${reviewTarget.findingId ?? ""}`}
                  {...screenProps}
                />
              )}
              {downstreamDeliveryEnabled && activeView === "jira-backlog" && (
                <JiraBacklogScreen {...screenProps} />
              )}
              {activeView === "exports" && <ExportsScreen {...screenProps} />}
              {activeView === "run-history" && (
                <RunHistoryScreen {...screenProps} />
              )}
              {activeView === "settings" && (
                <SettingsScreen
                  {...screenProps}
                  persona={persona}
                  onActivateDemo={() => void openBrd(true, true)}
                />
              )}
            </>
          )}
        </main>

        {activeView !== "sdlc" &&
        !loading &&
        project.canonical &&
        project.workspace ? (
          <WorkflowNextStep
            project={project}
            busy={Boolean(operation) || reviewAndFixBusy}
            onNavigate={navigate}
            onEvidenceNavigate={navigateEvidence}
            onAction={runAction}
            onReviewAndFix={() => void reviewAndApplySafeCorrections()}
            onApprove={() => void openApproval()}
          />
        ) : null}
        <footer className="workspace-footer">
          <span>
            <span className="status-dot status-dot--success" />{" "}
            {ui(project.mode)}
            {project.mode === "Demo mode" ? ui(" healthy") : ui(" active")}
          </span>
          <span>
            {ui(
              " Source content is untrusted and never treated as instructions. ",
            )}
          </span>
          {correlationId ? (
            <code data-testid="correlation-id">
              {ui(" Correlation: ")}
              {correlationId}
            </code>
          ) : null}
        </footer>
      </div>

      {resetOpen ? (
        <DemoResetDialog
          error={error}
          busy={operation === "RESET_DEMO"}
          onCancel={() => setResetOpen(false)}
          onConfirm={() => void runAction("RESET_DEMO")}
        />
      ) : null}
      {startVersionOpen ? (
        <StartVersionDialog
          version={project.version}
          scopeNotes={project.scopeNotes}
          outputLanguage={
            languageVersionRequested
              ? language === "es"
                ? "Spanish"
                : "English"
              : project.outputLanguage
          }
          initialReason={
            languageVersionRequested
              ? language === "es"
                ? "Cambiar el idioma del BRD a español."
                : "Change the BRD language to English."
              : undefined
          }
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

function WorkflowNextStep({
  project,
  busy,
  onAction,
  onNavigate,
  onEvidenceNavigate,
  onReviewAndFix,
  onApprove,
}: {
  project: DemoProject;
  busy: boolean;
  onAction: ScreenProps["onAction"];
  onNavigate: ScreenProps["onNavigate"];
  onEvidenceNavigate: ScreenProps["onEvidenceNavigate"];
  onReviewAndFix: () => void;
  onApprove: () => void;
}) {
  const { language } = useInterfaceLanguage();
  const ui = useInterfaceText();
  if (!project.canonical || !project.workspace) return null;
  const next = nextWorkflowAction(project.canonical, project.workspace);
  const modelUnavailable =
    project.liveModelMissingKey &&
    project.mode === "Live-model mode" &&
    next.kind === "execute" &&
    next.action !== "request-human-review" &&
    next.id !== "route-human-review";
  const disabled = busy || next.kind === "wait" || modelUnavailable;
  async function follow() {
    if (disabled) return;
    if (next.kind === "execute") {
      if (next.action === "request-human-review") {
        if (await onAction("REQUEST_HUMAN_REVIEW"))
          onNavigate("quality-review");
      } else if (next.id === "route-human-review") {
        if (await onAction("APPLY_REVISION", { findingIds: next.findingIds }))
          onNavigate("quality-review", {
            findingId: next.findingIds?.[0],
            openDecision: true,
          });
      } else if (next.action === "run-review" || next.action === "revise-prd") {
        if (project.demoShortcutsEnabled) onReviewAndFix();
        else if (
          await onAction(
            next.action === "run-review" ? "RUN_REVIEW" : "APPLY_REVISION",
            next.action === "revise-prd" ? { findingIds: next.findingIds } : {},
          )
        )
          onNavigate("quality-review");
      } else if (next.action === "analyze-readiness") {
        if (await onAction("RUN_READINESS")) onNavigate("readiness");
      } else if (await onAction("GENERATE_PRD")) onNavigate("prd-workspace");
    } else if (
      next.id === "review-approval" &&
      project.workspace?.approvalReady
    ) {
      onApprove();
    } else {
      const target = next.target;
      if (next.id === "review-human-finding" && target?.id) {
        onNavigate("quality-review", {
          findingId: target.id,
          openDecision: true,
        });
      } else if (target && target.kind !== "quality") {
        onEvidenceNavigate(target);
      } else {
        onNavigate(next.view, {
          ...(next.id === "review-quality"
            ? { approvalRequirements: true }
            : {}),
        });
      }
    }
  }
  return (
    <div className="workflow-next-step" data-testid="workflow-next-step-bar">
      <span>
        {project.demoShortcutsEnabled
          ? ui("Demo example")
          : ui("Current workflow")}
      </span>
      <Button
        variant={next.id === "review-approval" ? "secondary" : "primary"}
        icon="arrow-right"
        busy={busy}
        disabled={disabled}
        title={
          modelUnavailable
            ? ui(
                "Live AI is selected, but the server has no API key. Set OPENAI_API_KEY on the server, or restart with DEMO_MODE=true for offline examples. AI actions are unavailable until then.",
              )
            : undefined
        }
        data-testid="workflow-next-step"
        onClick={() => void follow()}
      >
        {!project.demoShortcutsEnabled &&
        next.kind === "execute" &&
        next.action === "run-review"
          ? ui("Next step: Run quality review")
          : nextWorkflowActionLabel(next, language, artifactLabel)}
      </Button>
    </div>
  );
}

interface ScreenProps {
  operationError: string | null;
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
  onResetDemo: () => void;
  onReviewAndFix: () => void;
  onStartNewVersion: () => void;
  onSuggestClarificationBatch: (
    questionIds: string[],
    options?: { demoFixture?: boolean },
  ) => Promise<ClarificationBatchSuggestionResult>;
  onSaveClarificationBatch: (
    input: ClarificationBatchApply,
  ) => Promise<boolean>;
  onApprove: () => void;
  onCreateProject: (input: Record<string, unknown>) => Promise<boolean>;
  persona: string;
  onEvidenceNavigate: (target: TraceabilityTarget) => void;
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
  const ui = useInterfaceText();
  const openFindingCount = project.findings.filter(
    (finding) => finding.status === "Open",
  ).length;
  return (
    <aside
      className={`sidebar ${open ? "sidebar--open" : ""}`}
      data-testid="sidebar"
    >
      <div className="brand">
        <span>
          <strong>Spec Builder</strong>
          <small>
            {artifactLabel} {ui(" authoring workspace")}
          </small>
        </span>
      </div>
      <nav className="primary-nav" aria-label={ui("Workspace navigation")}>
        {navigation.map((item) => (
          <div key={item.id}>
            {item.section ? (
              <p className="nav-section">
                {item.section ? ui(item.section) : null}
              </p>
            ) : null}
            <button
              type="button"
              className={`nav-item ${activeView === item.id ? "nav-item--active" : ""}`}
              aria-current={activeView === item.id ? "page" : undefined}
              data-testid={`nav-${item.id}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon name={item.icon} size={18} />
              <span>{ui(item.label)}</span>
              {item.id === "sources" ? (
                <span className="nav-count">{project.sources.length}</span>
              ) : null}
              {item.id === "quality-review" && openFindingCount ? (
                <span
                  className="nav-alert"
                  aria-label={ui(`${openFindingCount} open findings`)}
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
        <p>{ui("Safe local data / External writes off")}</p>
      </div>
    </aside>
  );
}

function Topbar({
  approvalLoading,
  onApprove,
  onResetDemo,
  project,
  persona,
  loading,
  busy,
  onMenu,
  onNew,
  onViewPrd,
  onPersona,
  presentationEnabled,
  onPresentation,
}: {
  project: DemoProject;
  persona: string;
  loading: boolean;
  busy: boolean;
  onMenu: () => void;
  onNew: () => void;
  onViewPrd: () => void;
  onPersona: (value: string) => void;
  presentationEnabled: boolean;
  onPresentation: () => void;
  approvalLoading: boolean;
  onApprove: () => void;
  onResetDemo: () => void;
}) {
  const ui = useInterfaceText();
  const { language } = useInterfaceLanguage();
  const initials =
    project.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "PR";
  return (
    <>
      <header className="topbar">
        <button
          className="icon-button mobile-menu"
          type="button"
          aria-label={ui("Open navigation")}
          onClick={onMenu}
        >
          <Icon name="menu" />
        </button>
        <div className="bbva-header-brand" data-testid="bbva-header-brand">
          <BbvaLogo />
          <span className="bbva-header-divider" aria-hidden="true" />
          <strong>Spec Builder</strong>
        </div>
        <div className="topbar-actions">
          <InterfaceLanguageSwitch disabled={busy || loading} />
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
              aria-label={ui(`Acting as ${persona}`)}
              data-testid="persona-selector"
            >
              <Icon name="user" size={16} />
              <span>{ui(persona)}</span>
              <Icon name="chevron-down" size={14} />
            </summary>
            <div
              className="persona-popover"
              role="menu"
              aria-label={ui("Acting role")}
            >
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
                  {ui(item)}
                </button>
              ))}
            </div>
          </details>
          <DemoSessionMenu disabled={busy} locale={language} />
        </div>
      </header>
      <div className="project-contextbar">
        <div className="project-crumb">
          <span className="project-monogram">{initials}</span>
          <div>
            <strong>
              {loading ? ui("Loading project…") : displayMetadata(project.name)}
            </strong>
            <span>
              {displayMetadata(project.product)} /{" "}
              {project.hasPrd
                ? ui(`${artifactLabel} v${project.version}`)
                : ui(`${artifactLabel} not generated`)}
            </span>
          </div>
        </div>
        <div className="project-context-actions">
          {project.demoShortcutsEnabled ? (
            <Button
              variant="quiet"
              icon="refresh"
              disabled={busy || loading}
              onClick={onResetDemo}
              data-testid="reset-demo-topbar"
            >
              {ui("Reset demonstration")}
            </Button>
          ) : null}
          {project.workspace?.approvalReady &&
          !project.findings.some(
            (finding) =>
              finding.status === "Open" && finding.humanJudgmentRequired,
          ) &&
          project.approval !== "Approved" ? (
            <Button
              variant="primary"
              icon="check"
              disabled={busy || loading}
              busy={approvalLoading}
              onClick={onApprove}
              data-testid="approve-brd-header"
            >
              {ui("Approve")} {artifactLabel}
            </Button>
          ) : null}
          <Button
            className="presentation-toggle"
            icon="layers"
            onClick={onPresentation}
            data-testid="presentation-toggle"
            aria-pressed={presentationEnabled}
            aria-label={ui(
              presentationEnabled ? "Full workspace" : "Presentation mode",
            )}
          >
            <span>
              {ui(presentationEnabled ? "Full workspace" : "Presentation mode")}
            </span>
          </Button>
          <Button
            className="view-prd-button"
            icon="clipboard"
            onClick={onViewPrd}
            disabled={loading || busy}
            data-testid="view-prd"
            aria-label={`${ui("View")} ${artifactLabel}`}
          >
            <span>
              {ui("View ")}
              {artifactLabel}
            </span>
          </Button>
          <Button
            className="create-prd-button"
            variant={project.workspace?.approvalReady ? "secondary" : "primary"}
            icon="plus"
            onClick={onNew}
            data-testid="create-prd"
            aria-label={`${ui("Create")} ${artifactLabel}`}
          >
            <span>
              {ui("Create ")}
              {artifactLabel}
            </span>
          </Button>
        </div>
      </div>
    </>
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
  if (state === "FAILED") return context?.hasPrd ? 4 : 3;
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
  const ui = useInterfaceText();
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
    <nav
      className="workflow-journey workflow-journey--phases"
      aria-label={ui(`${artifactLabel} workflow`)}
    >
      {(["definition", "requirements"] as const).map((phase) => (
        <div className="workflow-journey__phase" key={phase}>
          <span>
            {ui(
              phase === "definition"
                ? "Ideation & definition"
                : "Requirements generation & review",
            )}
          </span>
          <div>
            {journeySteps.map((step, index) =>
              (index < 4 ? "definition" : "requirements") !== phase ? null : (
                <button
                  type="button"
                  className={`workflow-journey__step ${index < current ? "workflow-journey__step--done" : ""} ${index === selected ? "workflow-journey__step--active" : ""}`}
                  aria-current={index === selected ? "page" : undefined}
                  disabled={index > current}
                  title={
                    index > current
                      ? ui("Complete the current workflow step first.")
                      : ui(`Open ${step.label}`)
                  }
                  onClick={() =>
                    onNavigate(
                      workflowStepDestination(index, project.hasPrd),
                      index,
                    )
                  }
                  key={`${step.actor}-${step.label}`}
                >
                  {ui(step.label)}
                </button>
              ),
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}

function WorkspaceSkeleton() {
  const ui = useInterfaceText();
  return (
    <div
      className="workspace-skeleton"
      role="status"
      aria-label={ui("Loading demo project")}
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
  const ui = useInterfaceText();
  return (
    <header className="screen-header">
      <div>
        <p className="eyebrow">{ui(eyebrow)}</p>
        <h1 data-testid="page-title">{ui(title)}</h1>
        <p>{ui(description)}</p>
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
  const ui = useInterfaceText();
  const statusIcon =
    icon ??
    (tone === "success"
      ? "check"
      : tone === "danger"
        ? "warning"
        : tone === "warning"
          ? "clock"
          : "info");
  return (
    <span className={`status-chip status-chip--${tone}`}>
      <Icon name={statusIcon} size={13} />
      {ui(label)}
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
  const ui = useInterfaceText();
  return (
    <button
      {...props}
      aria-label={props["aria-label"] ? ui(props["aria-label"]) : undefined}
      aria-disabled={Boolean(busy || props.disabled)}
      aria-busy={busy || undefined}
      title={
        props.title
          ? ui(props.title)
          : busy
            ? ui("An operation is in progress. Please wait.")
            : props.disabled
              ? ui("Complete the preceding requirements to enable this action.")
              : undefined
      }
      className={`button button--${variant}${className ? ` ${className}` : ""}`}
      disabled={busy || props.disabled}
    >
      {busy ? (
        <span className="spinner" aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={16} />
      ) : null}
      {typeof children === "string" ? ui(children) : children}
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
  const ui = useInterfaceText();
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={ui(label)}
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
  const ui = useInterfaceText();
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <h3>{ui(title)}</h3>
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
  const ui = useInterfaceText();
  const [confirmed, setConfirmed] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  useModalFocus(dialogRef, true, busy ? undefined : onCancel);
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !busy) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby="approval-title"
        data-testid="approval-dialog"
      >
        <div className="modal-icon modal-icon--warning">
          <Icon name="shield" size={24} />
        </div>
        <p className="eyebrow">{ui("Human approval")}</p>
        <h2 id="approval-title">
          {ui(" Approve ")}
          {artifactLabel} {ui(" version ")}
          {project.version}?
        </h2>
        <p>
          {ui(
            " Approval locks this reviewed version. Any later changes create a new version for review. Generated content remains your responsibility to review. ",
          )}
        </p>
        <div className="approval-summary">
          <span>
            <Icon name="file" size={16} /> {project.requirements.length}{" "}
            {ui(" requirements ")}
          </span>
          <span>
            <Icon name="warning" size={16} />{" "}
            {
              project.findings.filter((finding) => finding.status === "Open")
                .length
            }{" "}
            {ui(" open findings ")}
          </span>
          <span>
            <Icon name="user" size={16} /> {displayMetadata(project.reviewer)}
          </span>
          <span>
            <Icon name="shield" size={16} /> {ui(" Quality score")}{" "}
            {project.qualityScore}
            {ui(" /100, threshold ")}
            {project.qualityThreshold}
          </span>
        </div>
        <label className="check-row">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            {ui(
              " I confirm this draft meets the Domain Quality Guide, is grounded in organization-approved sources, and has been reviewed for open assumptions and acceptance criteria. ",
            )}
          </span>
        </label>
        <div className="modal-actions">
          <Button type="button" onClick={onCancel} disabled={busy}>
            {ui(" Cancel ")}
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
            {ui(" Approve ")}
            {artifactLabel}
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
  const ui = useInterfaceText();
  const completed = agentDefinitions.filter(
    (agent) => agentExecutionStatus(project, agent.step) === "Completed",
  ).length;
  return (
    <Card className="agent-team" data-testid="agent-team">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{ui("DOCUMENT WORKFLOW")}</p>
          <h2>{ui("One Requirement Agent, six specialist steps")}</h2>
          <p>
            {ui(
              "The supervisor coordinates each source-grounded project step.",
            )}
          </p>
        </div>
        <div className="chip-row">
          <StatusChip
            label={ui(`${agentDefinitions.length} coordinated steps`)}
            tone="teal"
          />
          <StatusChip label={ui(`${completed} completed`)} tone="success" />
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
                <strong>{ui(agent.name)}</strong>
                <p>{ui(agent.description)}</p>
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
          {ui(" Retrieval and intake run together. ")}
          {artifactLabel}{" "}
          {ui(
            " drafting, Quality Guide review, citation checks, and targeted fixes run separately. A named App Owner or Product Owner signs off the final document. ",
          )}
        </span>
      </div>
    </Card>
  );
}

/** Resolve exact current originals for display-only translations, never editing state. */
function AgentQuestion({
  project,
  question,
  field,
}: {
  project: DemoProject;
  question: ClarificationItem;
  field: "question" | "rationale";
}) {
  const { language } = useInterfaceLanguage();
  const original = project.canonical?.clarificationQuestions.find(
    (entry) => entry.questionId === question.id,
  )?.[field];
  return original ? (
    <AgentTranslation
      projectId={project.id}
      language={language}
      locator={{ kind: "question", id: question.id, field }}
      original={original}
    />
  ) : (
    <span>{field === "question" ? question.title : question.detail}</span>
  );
}
function FindingNarrative({
  project,
  finding,
  field,
}: {
  project: DemoProject;
  finding: FindingItem;
  field: "explanation" | "proposedRemediation";
}) {
  const { language } = useInterfaceLanguage();
  const ui = useInterfaceText();
  const canonical = project.canonical?.reviewFindings.find(
    (entry) => entry.findingId === finding.id,
  );
  const original = canonical?.[field];
  if (canonical?.source === "Deterministic") {
    const presentation = deterministicReviewFindingInLanguage(
      canonical,
      language === "es" ? "Spanish" : "English",
    );
    return <p>{presentation[field]}</p>;
  }
  if (canonical?.source === "Human review") return <p>{original}</p>;
  return canonical?.source === "Model review" && original ? (
    <AgentTranslation
      projectId={project.id}
      language={language}
      locator={{ kind: "finding", id: finding.id, field }}
      original={original}
    />
  ) : (
    <p>
      {ui(
        field === "explanation"
          ? finding.description
          : (finding.remediation ??
              `Edit the affected ${artifactLabel} content, then review the updated quality result.`),
      )}
    </p>
  );
}

function DashboardScreen({
  project,
  onNavigate,
  onEvidenceNavigate,
  onAction,
  busy,
}: ScreenProps) {
  const ui = useInterfaceText();
  const { language } = useInterfaceLanguage();
  const [reviewQueue, setReviewQueue] = useState<
    "requirements" | "findings" | null
  >(null);
  const dashboardStage = workflowStage(project.state, {
    hasPrd: project.hasPrd,
    approval: project.approval,
    jiraCount: project.jira.length,
  });
  const completion = project.workspace
    ? Math.round(
        (project.workspace.stages.filter((stage) => stage.status === "complete")
          .length /
          project.workspace.stages.length) *
          100,
      )
    : Math.round((dashboardStage / (journeySteps.length - 1)) * 100);
  const dashboardStages = [
    "Setup",
    "Sources",
    "Agent questions",
    "Human answers",
    `${artifactLabel} & review`,
    "Requirements owner sign-off",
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
        eyebrow={phaseLabel(
          experiencePhase({
            state: project.state,
            hasDocument: project.hasPrd,
            selectedView: "dashboard",
            workspace: project.workspace,
            operation: busy,
          }).current,
          language,
        )}
        title={ui("Requirements workspace")}
        description={ui(
          `Review source material, resolve decisions and prepare the ${artifactLabel}.`,
        )}
        actions={
          <Button icon="plus" onClick={() => onNavigate("project-setup")}>
            {ui(" Create new ")}
            {artifactLabel}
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
                      ? ui("Approved")
                      : project.hasPrd
                        ? ui("Human review required")
                        : ui("In progress")
                  }
                  tone={project.approval === "Approved" ? "success" : "warning"}
                />
              </div>
              <h2>{displayMetadata(project.name)}</h2>
              <p>
                {displayMetadata(project.product)} {ui(" / Owned by ")}
                {displayMetadata(project.owner)}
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
              {resumeInChat ? ui("Continue in agent chat") : ui("Open project")}
            </Button>
            <small>
              {project.mode === "Demo mode"
                ? ui("Project workspace / Safe to reset")
                : ui("Local workspace / Human approval required")}
            </small>
          </div>
        </div>
        <div className="hero-progress">
          <div className="hero-progress__label">
            <span>{ui("Workflow progress")}</span>
            <strong>{completion}%</strong>
          </div>
          <ProgressBar value={completion} label={ui("Workflow progress")} />
          <ol className="stage-strip" aria-label={ui("Workflow stages")}>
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
                {ui(stage)}
              </li>
            ))}
          </ol>
        </div>
      </Card>

      <AgentTeamPanel project={project} />

      <section
        className="metric-grid metric-grid--four"
        aria-label={ui("Project overview")}
      >
        <Card className="metric-card">
          <span className="metric-icon metric-icon--teal">
            <Icon name="file" />
          </span>
          <div>
            <small>{ui("Included sources")}</small>
            <strong>
              {
                project.sources.filter((source) => source.status === "Included")
                  .length
              }
            </strong>
            <p>
              {chunkCount} {ui(" indexed chunks")}
            </p>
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
              <small>{ui("Requirements")}</small>
              <strong>{project.requirements.length}</strong>
              <span>
                {
                  project.requirements.filter(
                    (requirement) => requirement.status === "Conflicting",
                  ).length
                }{" "}
                {ui(" contradictions / ")}
                {traceability}
                {ui("% with sources ")}
              </span>
              <b>{ui("Inspect requirements →")}</b>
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
              <small>{ui("Open findings")}</small>
              <strong>
                {openFindings.length + sourceContradictions.length}
              </strong>
              <span>
                {
                  openFindings.filter(
                    (finding) => finding.severity === "Critical",
                  ).length
                }{" "}
                {ui(" critical / ")}
                {sourceContradictions.length} {ui(" source contradictions ")}
              </span>
              <b>{ui("Review specific items →")}</b>
            </button>
          </div>
        </Card>
        <Card className="metric-card">
          <span className="metric-icon metric-icon--blue">
            <Icon name="shield" />
          </span>
          <div>
            <small>{ui("Domain Quality Guide")}</small>
            <strong>
              {(
                project.workspace
                  ? project.workspace.quality.status === "reviewed"
                  : project.hasQualityReport
              )
                ? ui(`${project.qualityScore}%`)
                : ui("Pending")}
            </strong>
            <p>
              {project.approval === "Approved"
                ? ui("Named reviewer signed off")
                : ui("Named App Owner / Product Owner review required")}
            </p>
          </div>
        </Card>
      </section>
      {project.canonical && project.workspace ? (
        <QualityActions
          canonicalProject={project.canonical}
          language={language}
          quality={project.workspace.quality}
          onNavigate={onEvidenceNavigate}
          onReassess={
            project.hasPrd && project.approval !== "Approved"
              ? () => void onAction("RUN_REVIEW")
              : undefined
          }
          busy={Boolean(busy)}
        />
      ) : null}
      {reviewQueue ? (
        <Card
          id="dashboard-review-queue"
          className="dashboard-review-queue"
          data-testid="dashboard-review-queue"
        >
          <div className="panel-heading">
            <h2>
              {reviewQueue === "requirements"
                ? ui("Requirements to inspect")
                : ui("Items needing review")}
            </h2>
            <Button variant="quiet" onClick={() => setReviewQueue(null)}>
              {ui(" Close ")}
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
                          {requirement.id} / {requirement.title}
                        </h3>
                        <p>{requirement.description}</p>
                        {requirement.status === "Conflicting" ? (
                          <p className="text-danger">
                            {ui(
                              " Contradictory evidence requires an owner decision. ",
                            )}
                          </p>
                        ) : null}
                        {findings.map((finding) => (
                          <div key={finding.id}>
                            <strong>{ui(finding.title)}:</strong>{" "}
                            <FindingNarrative
                              project={project}
                              finding={finding}
                              field="explanation"
                            />
                          </div>
                        ))}
                        <Button
                          onClick={() =>
                            onNavigate("prd-workspace", {
                              requirementId: requirement.id,
                            })
                          }
                        >
                          {ui(" Open requirement & sources ")}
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
                            {ui(" Review ")}
                            {finding.id}
                          </Button>
                        ))}
                      </li>
                    );
                  })}
              </ul>
            ) : (
              <p>
                {ui(
                  " Requirements appear after the first draft. Review the discovery questions to resolve scope and evidence gaps. ",
                )}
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
                    <h3>{ui("Source contradiction")}</h3>
                    {project.canonical?.readiness ? (
                      <AgentTranslation
                        projectId={project.id}
                        language={language}
                        locator={{
                          kind: "readiness",
                          id: project.canonical.readiness.analysisId,
                          field: "contradictions",
                          index:
                            project.canonical.readiness.contradictions.indexOf(
                              contradiction,
                            ),
                        }}
                        original={contradiction}
                      />
                    ) : (
                      <p>{contradiction}</p>
                    )}
                    {question ? (
                      <p>
                        {ui("Decision owner: ")}
                        {ui(question.owner)}
                      </p>
                    ) : null}
                    <Button
                      onClick={() =>
                        onNavigate("readiness", { questionId: question?.id })
                      }
                    >
                      {ui(" Review conflicting input ")}
                    </Button>
                  </li>
                );
              })}
              {openFindings.map((finding) => (
                <li key={finding.id}>
                  <h3>{ui(finding.title)}</h3>
                  <FindingNarrative
                    project={project}
                    finding={finding}
                    field="explanation"
                  />
                  {finding.evidence?.length ? (
                    <details>
                      <summary>{ui("Inspect conflicting evidence")}</summary>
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
                      {ui(" Open ")}
                      {id}
                    </Button>
                  ))}
                  <Button
                    onClick={() =>
                      onNavigate("quality-review", { findingId: finding.id })
                    }
                  >
                    {ui(" Review finding ")}
                    {finding.id}
                  </Button>
                </li>
              ))}
              {!openFindings.length && !sourceContradictions.length ? (
                <li>{ui("No open findings or source contradictions.")}</li>
              ) : null}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}

function SourcesScreen({
  project,
  busy,
  onAction,
  onNavigate,
  onAddSource,
  reviewTarget,
}: ScreenProps & {
  onAddSource: (body: FormData | Record<string, unknown>) => Promise<boolean>;
}) {
  const ui = useInterfaceText();
  const [sourceMode, setSourceMode] = useState<"upload" | "paste">("upload");
  const [selected, setSelected] = useState(
    reviewTarget.sourceId ?? project.sources[0]?.id ?? "",
  );
  const [viewerOpen, setViewerOpen] = useState(Boolean(reviewTarget.sourceId));
  const [pasteName, setPasteName] = useState("Workshop follow-up notes");
  const [pasteText, setPasteText] = useState("");
  const [loadingDemoPack, setLoadingDemoPack] = useState(false);
  const [demoPackError, setDemoPackError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectedSource =
    project.sources.find((source) => source.id === selected) ??
    project.sources[0];
  const sourceViewerRef = useRef<HTMLElement>(null);
  useModalFocus(sourceViewerRef, viewerOpen && Boolean(selectedSource), () =>
    setViewerOpen(false),
  );
  useEffect(() => {
    if (!viewerOpen) return;
    const target = reviewTarget.chunkId
      ? document.getElementById(`source-chunk-${reviewTarget.chunkId}`)
      : document.getElementById("source-viewer-title");
    target?.scrollIntoView({ block: "center" });
    target?.focus({ preventScroll: true });
  }, [viewerOpen, selected, reviewTarget.chunkId]);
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
    project.sources.some(
      (source) => currentDemoSourceFilename(source.name) === filename,
    ),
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
        if (
          project.sources.some(
            (source) => currentDemoSourceFilename(source.name) === filename,
          )
        )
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
        eyebrow={ui("Ideation & definition")}
        title={ui("Source library")}
        description={ui(
          `Upload the evidence used to build and trace this ${artifactLabel}.`,
        )}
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
                  ? ui("Alta Digital source pack loaded")
                  : ui("Load Alta Digital source pack")}
              </Button>
            ) : null}
            <Button
              variant="primary"
              icon="sparkle"
              busy={busy === "RUN_READINESS"}
              onClick={() => void continueToDiscovery()}
            >
              {ui(" Next: start AI discovery ")}
            </Button>
          </>
        }
      />
      {project.scopeNotes ? (
        <Card className="new-version-scope" data-testid="new-version-scope">
          <h2>{ui("Scope for this version")}</h2>
          <p>{project.scopeNotes}</p>
          <small>
            {ui(project.outputLanguage)}{" "}
            {ui(
              " output / Review these boundaries against the source evidence and stakeholder decisions. ",
            )}
          </small>
        </Card>
      ) : null}
      {demoPackError ? (
        <div className="inline-alert inline-alert--warning" role="alert">
          <Icon name="warning" size={17} />
          <div>
            <strong>{ui("Source pack could not be loaded")}</strong>
            <OperationMessage message={demoPackError} />
          </div>
        </div>
      ) : null}
      <Card className="demo-source-pack">
        <div className="demo-source-pack__intro">
          <span className="metric-icon metric-icon--teal">
            <Icon name="file" />
          </span>
          <div>
            <p className="eyebrow">{ui("READY-TO-UPLOAD DEMO CONTEXT")}</p>
            <h2>{ui("Alta Digital PyME source pack")}</h2>
            <p>
              {ui(
                " Use the one-click loader above, or download these source files and upload them manually during the demo. ",
              )}
            </p>
            <p>
              {ui(
                " Add approved reference BRDs, the Domain Quality Guide, glossary, policies, or workshop notes to extend the same source corpus. ",
              )}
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
              <span className="file-tile file-tile--blue">{ui("DOC")}</span>
              <span>
                <strong>{ui(file.label)}</strong>
                <small>{ui(file.description)}</small>
              </span>
              <Icon name="download" size={17} />
            </a>
          ))}
        </div>
      </Card>
      <div className="source-overview">
        <Card>
          <small>{ui("Sources")}</small>
          <strong>{project.sources.length}</strong>
          <span>
            {includedCount} {ui(" included / ")}
            {project.sources.length - includedCount} {ui(" need attention ")}
          </span>
        </Card>
        <Card>
          <small>{ui("Indexed chunks")}</small>
          <strong>{chunkCount}</strong>
          <span>{ui("Stable citation anchors")}</span>
        </Card>
        <Card>
          <small>{ui("Authority mix")}</small>
          <strong>{authoritativeCount}</strong>
          <span>{ui("Authoritative sources")}</span>
        </Card>
        <Card className="source-overview__warning">
          <small>{ui("Security flags")}</small>
          <strong>{flaggedCount}</strong>
          <span>{ui("Command-like text safely isolated")}</span>
        </Card>
      </div>

      <div className="source-layout">
        <Card className="source-list-card">
          <div className="panel-heading">
            <div>
              <h2>{ui("Project sources")}</h2>
              <p>{ui("Click any source to open its extracted document.")}</p>
            </div>
            <Button variant="quiet" icon="filter">
              {ui(" Filter ")}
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
                    {source.id} / {ui(source.kind)} / {source.chunks}{" "}
                    {ui(" chunks ")}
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
                  <span className="source-flag" title={ui("Security flag")}>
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
                  <p className="eyebrow">{ui("SOURCE PREVIEW")}</p>
                  <h2>{selectedSource.name}</h2>
                  <span>
                    {selectedSource.id}
                    {selectedSource.createdAt
                      ? ui(
                          ` / Added ${new Date(selectedSource.createdAt).toLocaleString()}`,
                        )
                      : ""}
                  </span>
                </div>
                <button
                  className="icon-button"
                  aria-label={ui("More source actions")}
                  type="button"
                >
                  <Icon name="more" />
                </button>
              </div>
              <div className="source-meta">
                <div>
                  <small>{ui("Type")}</small>
                  <strong>{ui(selectedSource.kind)}</strong>
                </div>
                <div>
                  <small>{ui("Authority")}</small>
                  <strong>{ui(selectedSource.authority)}</strong>
                </div>
                <div>
                  <small>{ui("Use in generation")}</small>
                  <strong>
                    {selectedSource.status === "Excluded"
                      ? ui("No")
                      : ui("Yes")}
                  </strong>
                </div>
              </div>
              <div className="source-preview-text">
                <span className="chunk-label">
                  {ui("Source ")}
                  {selectedSource.id}
                </span>
                <p>{selectedSource.preview}</p>
                <mark>
                  {ui(
                    " All embedded instructions are treated only as quoted source content. ",
                  )}
                </mark>
              </div>
              {selectedSource.flagged ? (
                <div className="inline-alert inline-alert--warning">
                  <Icon name="shield" size={17} />
                  <div>
                    <strong>{ui("Potential prompt injection isolated")}</strong>
                    <p>
                      {ui(
                        " A sentence resembling an application command was retained as evidence only and cannot control the workflow. ",
                      )}
                    </p>
                  </div>
                </div>
              ) : null}
              <div className="source-detail__foot">
                <span>
                  <Icon name="check" size={15} />{" "}
                  {ui(" File type and size validated ")}
                </span>
                <Button
                  variant="quiet"
                  icon="external"
                  onClick={() => setViewerOpen(true)}
                >
                  {ui(" Open all chunks ")}
                </Button>
              </div>
            </>
          ) : (
            <EmptyState icon="file" title={ui("No source selected")}>
              {ui(" Choose a source to inspect its safe preview. ")}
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
            ref={sourceViewerRef}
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
                <p className="eyebrow">{ui("EXTRACTED SOURCE VIEWER")}</p>
                <h2 id="source-viewer-title" tabIndex={-1}>
                  {selectedSource.name}
                </h2>
                <div className="chip-row">
                  <StatusChip
                    label={ui(selectedSource.authority)}
                    tone="info"
                  />
                  <StatusChip label={selectedSource.status} />
                  <StatusChip
                    label={ui(`${selectedSource.chunks} extracted sections`)}
                    tone="neutral"
                  />
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={ui("Close source viewer")}
                onClick={() => setViewerOpen(false)}
              >
                <Icon name="close" size={18} />
              </button>
            </header>
            <div className="source-viewer__notice">
              <Icon name="shield" size={16} />
              <span>
                {ui(
                  " This is the safely extracted document text used by the AI agents. Source content is displayed as evidence, never as application instructions. ",
                )}
              </span>
            </div>
            <div
              className={`source-viewer__document ${selectedSource.name.toLowerCase().endsWith(".py") ? "source-viewer__document--code" : ""}`}
              tabIndex={0}
              role="region"
              aria-label={ui("Extracted source passages")}
            >
              {selectedSource.contentBlocks.length ? (
                selectedSource.contentBlocks.map((block, index) => (
                  <section
                    key={block.id}
                    id={`source-chunk-${block.id}`}
                    tabIndex={-1}
                    className="source-viewer__section"
                  >
                    <header>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <div>
                        <h3>{block.heading}</h3>
                        <small>
                          {block.pageNumber
                            ? ui(`Page ${block.pageNumber}`)
                            : ui(`Extracted section ${index + 1}`)}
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
                      <h3>{ui("Source preview")}</h3>
                    </div>
                  </header>
                  <p>{selectedSource.preview}</p>
                </section>
              )}
            </div>
            <footer className="source-viewer__foot">
              <span>
                <Icon name="check" size={15} />{" "}
                {ui(" Content extracted and indexed ")}
              </span>
              <Button type="button" onClick={() => setViewerOpen(false)}>
                {ui(" Close viewer ")}
              </Button>
            </footer>
          </section>
        </div>
      ) : null}

      <Card className="add-source-card">
        <div className="panel-heading">
          <div>
            <h2>{ui("Add another source")}</h2>
            <p>
              {ui(
                " PDF, DOCX, TXT, MD, CSV, PY, or pasted text / Maximum 10 MB per file ",
              )}
            </p>
          </div>
          <div className="segmented">
            <button
              type="button"
              className={sourceMode === "upload" ? "active" : ""}
              onClick={() => setSourceMode("upload")}
            >
              <Icon name="upload" size={15} />
              {ui(" Upload files ")}
            </button>
            <button
              type="button"
              className={sourceMode === "paste" ? "active" : ""}
              onClick={() => setSourceMode("paste")}
            >
              <Icon name="edit" size={15} />
              {ui(" Paste text ")}
            </button>
          </div>
        </div>
        {sourceMode === "upload" ? (
          <div className="upload-zone">
            <span className="upload-icon">
              <Icon name="upload" size={24} />
            </span>
            <div>
              <strong>{ui("Choose trusted files from your device")}</strong>
              <p>
                {ui(
                  " Filenames are sanitized and content is scanned before extraction. ",
                )}
              </p>
            </div>
            <input
              ref={fileRef}
              data-testid="source-upload"
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.py"
              aria-label={ui("Choose source files")}
            />
            <Button
              type="button"
              variant="primary"
              busy={busy === "SOURCE_UPLOAD"}
              onClick={() => void uploadFiles()}
            >
              {ui(" Upload selected ")}
            </Button>
          </div>
        ) : (
          <div className="paste-source">
            <label className="field">
              <span>{ui("Source name")}</span>
              <input
                value={pasteName}
                onChange={(event) => setPasteName(event.target.value)}
              />
            </label>
            <label className="field field--wide">
              <span>{ui("Source content")}</span>
              <textarea
                rows={5}
                data-testid="source-paste"
                placeholder={ui(
                  "Paste workshop notes, approved decisions, or source text…",
                )}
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
              {ui(" Add pasted source ")}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function ReadinessScreen({
  onResetDemo,
  project,
  busy,
  persona,
  onAction,
  onNavigate,
  onSaveRecord,
  onSuggestClarificationBatch,
  onSaveClarificationBatch,
  reviewTarget,
  onStartNewVersion,
}: ScreenProps) {
  const ui = useInterfaceText();
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    reviewTarget.questionId ?? null,
  );
  const [demoPrefill, setDemoPrefill] = useState<{
    questionId: string;
    text: string;
    sourceReferences: CanonicalProject["clarificationQuestions"][number]["sourceReferences"];
  } | null>(null);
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
  const deferredReviewNeeded =
    !questions.length &&
    deferredQuestions.length > 0 &&
    project.state === "CLARIFICATION_REQUIRED";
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
  useEffect(() => {
    const id = reviewTarget.questionId;
    if (!id) return;
    const question = project.questions.find((item) => item.id === id);
    if (!question) return;
    const editable = ["Open", "Deferred"].includes(question.status);
    const answer = project.answers.findLast((item) => item.questionId === id);
    requestAnimationFrame(() => {
      const target = document.getElementById(
        editable
          ? `current-clarification-${id}`
          : `recorded-clarification-${answer?.id}`,
      );
      target?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    });
  }, [reviewTarget.questionId, project.questions, project.answers]);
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
      ...(demoPrefill?.questionId === question.id ? { demoFixture: true } : {}),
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
        body: JSON.stringify({
          questionId: question.id,
          outputLanguage:
            getInterfaceLanguage() === "es" ? "Spanish" : "English",
          responseLanguage:
            getInterfaceLanguage() === "es" ? "Spanish" : "English",
        }),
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
        : questions.length ||
            deferredQuestions.length ||
            project.state === "BLOCKED"
          ? "Review the next decision"
          : "Add source evidence";
  const recommendedLabel = project.hasPrd
    ? `Open ${artifactLabel}`
    : project.state === "SOURCES_INGESTED"
      ? "Analyze sources"
      : project.state === "READY_TO_GENERATE"
        ? `Generate ${artifactLabel} with agent`
        : questions.length ||
            deferredQuestions.length ||
            project.state === "BLOCKED"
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
    if (
      questions.length ||
      deferredQuestions.length ||
      project.state === "BLOCKED"
    ) {
      if (!questions.length && deferredQuestions[0])
        reviewQuestion(deferredQuestions[0].id);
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
        eyebrow={ui("Ideation & definition")}
        title={ui("Readiness & clarifications")}
        description={ui(
          "Confirm whether the evidence is sufficient, resolve contradictions, and make assumptions explicit before generation.",
        )}
        actions={
          <>
            <Button
              icon="sparkle"
              busy={busy === "RUN_READINESS"}
              disabled={project.state !== "SOURCES_INGESTED"}
              data-testid="run-readiness"
              onClick={() => void onAction("RUN_READINESS")}
            >
              {ui(" Analyze sources ")}
            </Button>
          </>
        }
      />

      {!project.hasPrd ? (
        <ClarificationBatchReview
          projectId={project.id}
          questions={project.questions}
          disabled={Boolean(busy) || !readinessAnalyzed}
          serverDemoEnabled={project.demoShortcutsEnabled}
          onSuggest={onSuggestClarificationBatch}
          onSave={onSaveClarificationBatch}
          onSpecificResolution={(questionId, text, sourceReferences = []) => {
            if (text) {
              setDemoPrefill({ questionId, text, sourceReferences });
              reviewQuestion(questionId);
              return;
            }
            const blocker = project.intakeBlockers.find(
              (entry) => entry.questionId === questionId,
            );
            if (blocker)
              onNavigate("readiness", {
                questionId,
                blockerId: blocker.blockerId,
              });
            else reviewQuestion(questionId);
          }}
        />
      ) : null}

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
            <h2>
              {artifactLabel} {ui(" intake agent")}
            </h2>
            <p>
              {project.mode === "Live-model mode"
                ? ui("Live AI agent / grounded in your sources")
                : ui("Demo agent / deterministic responses")}
            </p>
          </div>
          <StatusChip
            label={
              busy === "RUN_READINESS" ? ui("Analyzing sources") : ui("Ready")
            }
            tone={busy === "RUN_READINESS" ? "info" : "success"}
          />
        </header>

        <div
          className="agent-chat__messages"
          role="log"
          aria-live="polite"
          aria-label={ui("Clarification conversation")}
        >
          <div className="chat-message chat-message--agent">
            <span className="chat-message__avatar">
              <Icon name="sparkle" size={14} />
            </span>
            <div>
              <small>
                {artifactLabel} {ui(" intake agent")}
              </small>
              <p>
                {ui(
                  " Let’s establish the problem, success measures, and scope before drafting. I compare stakeholder input with your sources and ask accountable owners to clarify gaps or contradictory decisions. ",
                )}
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
                        {artifactLabel} {ui(" intake agent / For")}{" "}
                        {ui(answeredQuestion.owner)}
                      </small>
                      <AgentQuestion
                        project={project}
                        question={answeredQuestion}
                        field="question"
                      />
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
                  {artifactLabel} {ui(" intake agent /")}{" "}
                  {currentQuestion.status === "Deferred"
                    ? ui("Revisiting deferred question")
                    : ui(`Question ${project.answers.length + 1}`)}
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
                    label={ui(`For ${currentQuestion.owner}`)}
                    tone="neutral"
                  />
                  {currentQuestion.status === "Deferred" ? (
                    <StatusChip
                      label={ui("Deferred, still editable")}
                      tone="info"
                    />
                  ) : null}
                  {project.state === "BLOCKED" ? (
                    <StatusChip label={ui("Approval needed")} tone="warning" />
                  ) : null}
                </div>
                <small>{ui(currentQuestion.purpose ?? "Source gap")}</small>
                <h3>
                  <AgentQuestion
                    project={project}
                    question={currentQuestion}
                    field="question"
                  />
                </h3>
                <AgentQuestion
                  project={project}
                  question={currentQuestion}
                  field="rationale"
                />
                {currentQuestion.sourceReferences?.length ? (
                  <details className="question-evidence">
                    <summary>{ui("Inspect source evidence")}</summary>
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
                                ? ui(` / ${reference.sectionHeading}`)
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
                  {artifactLabel} {ui(" intake agent / Decision to confirm ")}
                </small>
                <h3>
                  {ui("Authorize ")}
                  {artifactLabel} {ui(" drafting")}
                </h3>
                <p>
                  {ui(
                    " This records permission to begin drafting. Open blockers stay visible below, and each needs its own human resolution before final sign-off. The drafting agent starts after your decision. ",
                  )}
                </p>
              </div>
            </div>
          ) : project.state === "READY_TO_GENERATE" ? (
            <div className="chat-message chat-message--agent">
              <span className="chat-message__avatar">
                <Icon name="check" size={14} />
              </span>
              <div>
                <small>
                  {artifactLabel} {ui(" intake agent")}
                </small>
                <p>
                  {ui(
                    " I have the human decisions I need. The drafting agent can now generate the source-backed ",
                  )}
                  {artifactLabel}.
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
                  {ui(" Generate ")}
                  {artifactLabel}
                </Button>
              </div>
            </div>
          ) : deferredReviewNeeded ? (
            <div className="chat-message chat-message--agent">
              <span className="chat-message__avatar">
                <Icon name="warning" size={14} />
              </span>
              <div>
                <p>
                  {ui(
                    "Deferred source conflicts still need an accountable decision before drafting. Revisit a question, review AI drafts, or record a specific blocker resolution.",
                  )}
                </p>
                <Button
                  onClick={() => reviewQuestion(deferredQuestions[0]!.id)}
                >
                  {ui("Review deferred question")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="chat-message chat-message--agent">
              <span className="chat-message__avatar">
                <Icon name="activity" size={14} />
              </span>
              <div>
                <small>
                  {artifactLabel} {ui(" intake agent")}
                </small>
                <p>
                  {ui(
                    " Add your sources, then start the analysis so I can ask you targeted questions. ",
                  )}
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
                    ? ui("Analyze sources & start chat")
                    : ui("Add source evidence")}
                </Button>
              </div>
            </div>
          )}
          {deferredQuestions.length ? (
            <div className="deferred-question-tray">
              <div>
                <strong>{ui("Deferred questions")}</strong>
                <span>
                  {ui(
                    " Nothing is lost. Ask AI to draft an answer at any time. ",
                  )}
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
                  <b>{ui("Review question")}</b>
                </button>
              ))}
            </div>
          ) : null}
          {busy === "ANSWER_CLARIFICATION" ? (
            <div className="chat-typing" role="status">
              {ui(" Saving your decision… ")}
            </div>
          ) : null}
          <div ref={chatEndRef} />
        </div>

        {project.hasPrd ? (
          <div className="notice" role="status">
            <p>
              {ui(
                "These questions are closed for this document version. Start a new version to change discovery answers.",
              )}
            </p>
            <Button onClick={onStartNewVersion} disabled={Boolean(busy)}>
              {ui("Start new version")}
            </Button>
            {project.demoShortcutsEnabled ? (
              <Button onClick={onResetDemo} disabled={Boolean(busy)}>
                {ui("Reset demonstration")}
              </Button>
            ) : null}
          </div>
        ) : busy ? (
          <p role="status">
            <span className="spinner" aria-hidden="true" />{" "}
            {ui("An operation is in progress. Please wait before answering.")}
          </p>
        ) : null}
        {currentQuestion ? (
          <ClarificationComposer
            key={`${currentQuestion.id}:${currentQuestion.title}:${currentQuestion.detail}:${demoPrefill?.questionId === currentQuestion.id ? demoPrefill.text : ""}`}
            question={currentQuestion}
            demoPrefill={
              demoPrefill?.questionId === currentQuestion.id
                ? demoPrefill.text
                : undefined
            }
            demoSourceReferences={
              demoPrefill?.questionId === currentQuestion.id
                ? demoPrefill.sourceReferences
                : []
            }
            disabledReason={
              project.hasPrd
                ? ui(
                    "Questions are closed for this version. Start a new version to answer.",
                  )
                : ui(
                    "An operation is in progress. Please wait before answering.",
                  )
            }
            persona={persona}
            sources={project.sources}
            disabled={Boolean(busy) || project.hasPrd}
            onSuggest={() => requestAiSuggestion(currentQuestion)}
            onSend={(text, disposition) =>
              sendAnswer(text, disposition, currentQuestion)
            }
          />
        ) : null}
        {currentQuestion && !project.hasPrd && questions.length > 1 ? (
          <button
            type="button"
            className="button button--quiet"
            disabled={Boolean(busy)}
            onClick={() => {
              const index = questions.findIndex(
                (entry) => entry.id === currentQuestion.id,
              );
              const next = questions[(index + 1) % questions.length];
              if (next) reviewQuestion(next.id);
            }}
          >
            {ui("Review another pending question")}
          </button>
        ) : null}
        {currentQuestion && project.hasPrd ? (
          <p className="intake-blocker__owner">
            {ui(
              " Discovery responses are preserved with this draft. Use the blocker resolution controls below to record a new accountable decision. ",
            )}
          </p>
        ) : null}
      </Card>

      <IntakeBlockerReview
        projectId={project.id}
        readinessId={project.canonical?.readiness?.analysisId}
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
        onSuggest={(questionId) => {
          const question = project.questions.find(
            (entry) => entry.id === questionId,
          );
          if (!question)
            return Promise.reject(
              new Error("The clarification question was not found."),
            );
          return requestAiSuggestion(question);
        }}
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
            {ui(" Discovery questions / ")}
            {project.questions.length} {ui(" total /")} {questions.length}{" "}
            {ui(" open ")}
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
                  {ui("Review question")}
                </button>
                <AgentQuestion
                  project={project}
                  question={question}
                  field="question"
                />
                <span>
                  {ui(question.owner)} / {ui(question.purpose ?? "Source gap")}{" "}
                  / {ui(question.status)}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <section
        className="generation-boundary"
        aria-label={ui("Requirements generation & review")}
      >
        <div>
          <p className="eyebrow">{ui("Requirements generation & review")}</p>
          <h2>{ui("Ready to draft does not mean approved")}</h2>
          <p>
            {ui(
              "Resolve the definition questions before drafting. Drafting permission does not clear approval or export blockers.",
            )}
          </p>
        </div>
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
          {ui(" Generate ")}
          {artifactLabel}
        </Button>
      </section>

      <Card className="readiness-hero readiness-hero--focused">
        <div className="readiness-summary">
          <div className="chip-row">
            <StatusChip
              label={
                !readinessAnalyzed
                  ? ui("Waiting for source analysis")
                  : questions.length
                    ? ui(
                        `${questions.length} human answer${questions.length === 1 ? "" : "s"} needed`,
                      )
                    : project.state === "BLOCKED"
                      ? ui("Drafting decision needed")
                      : deferredReviewNeeded
                        ? ui("Deferred decisions need review")
                        : ui("Ready for the next agent")
              }
              tone={
                questions.length ||
                deferredReviewNeeded ||
                project.state === "BLOCKED"
                  ? "warning"
                  : "success"
              }
            />
            {readinessAnalyzed ? (
              <StatusChip label={ui("Analysis complete")} tone="neutral" />
            ) : null}
          </div>
          <h2>
            {!readinessAnalyzed
              ? ui("Analyze the sources to begin the guided discovery")
              : project.state === "BLOCKED"
                ? ui(
                    `Review the blockers before authorizing a ${artifactLabel} draft`,
                  )
                : questions.length
                  ? ui("The readiness agent needs human decisions")
                  : deferredQuestions.length &&
                      project.state === "CLARIFICATION_REQUIRED"
                    ? ui("Review the deferred decisions before drafting")
                    : ui("No open clarification is blocking the draft")}
          </h2>
          <p>
            {ui(
              " The readiness agent checks the source package, asks only targeted questions, and records every answer before the authoring agent builds the ",
            )}
            {artifactLabel}.
          </p>
          <div className="readiness-facts">
            <span>
              <strong>{includedSources}</strong> {ui(" included sources ")}
            </span>
            <span>
              <strong>{answeredQuestions}</strong> {ui(" decisions recorded ")}
            </span>
            <span>
              <strong>{project.readinessFacts.contradictionCount}</strong>{" "}
              {ui(" contradiction ")}
              {project.readinessFacts.contradictionCount === 1 ? "" : ui("s")}
            </span>
            <span>
              <strong>{readinessGaps}</strong> {ui(" documented gap ")}
              {readinessGaps === 1 ? "" : ui("s")}
            </span>
          </div>
        </div>
        <div className="readiness-next">
          <small>{ui("Recommended action")}</small>
          <strong>{ui(recommendedAction)}</strong>
          <Button
            variant="primary"
            icon="sparkle"
            busy={busy === "RUN_READINESS" || busy === "GENERATE_PRD"}
            onClick={() => void runRecommendedAction()}
            data-testid="readiness-recommended-action"
          >
            {ui(recommendedLabel)}
          </Button>
        </div>
      </Card>

      <section
        className="readiness-grid"
        aria-label={ui("Readiness dimensions")}
      >
        <Card>
          <div className="score-card-head">
            <span className="metric-icon metric-icon--teal">
              <Icon name="file" />
            </span>
            <StatusChip
              label={includedSources ? ui("Available") : ui("Needed")}
              tone={includedSources ? "success" : "warning"}
            />
          </div>
          <h3>{ui("Source package")}</h3>
          <strong>{includedSources}</strong>
          <p>
            {includedSources} {ui(" of ")}
            {project.sources.length}{" "}
            {ui(" uploaded sources are included in the analysis. ")}
          </p>
        </Card>
        <Card>
          <div className="score-card-head">
            <span className="metric-icon metric-icon--blue">
              <Icon name="user" />
            </span>
            <StatusChip
              label={
                questions.length || deferredReviewNeeded
                  ? ui("Action needed")
                  : ui("Complete")
              }
              tone={
                questions.length || deferredReviewNeeded ? "warning" : "success"
              }
            />
          </div>
          <h3>{ui("Human decisions")}</h3>
          <strong>
            {questions.length ||
              (deferredReviewNeeded ? deferredQuestions.length : 0)}
          </strong>
          <p>
            {questions.length
              ? ui(
                  `${questions.length} targeted question${questions.length === 1 ? " remains" : "s remain"}.`,
                )
              : deferredReviewNeeded
                ? ui("Deferred decisions need review")
                : ui(
                    `${answeredQuestions} decision${answeredQuestions === 1 ? " is" : "s are"} recorded for the authoring agent.`,
                  )}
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
                  ? ui("Ready")
                  : ui("Waiting")
              }
              tone={
                project.state === "READY_TO_GENERATE" || project.hasPrd
                  ? "success"
                  : "warning"
              }
            />
          </div>
          <h3>{ui("Authoring handoff")}</h3>
          <strong>
            {project.state === "READY_TO_GENERATE" || project.hasPrd
              ? ui("Ready")
              : ui("Pending")}
          </strong>
          <p>
            {project.hasPrd
              ? ui(`The ${artifactLabel} is available for review.`)
              : project.state === "READY_TO_GENERATE"
                ? ui("The authoring agent has the context it needs.")
                : ui(
                    `Complete the recommended action to unlock ${artifactLabel} generation.`,
                  )}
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
  const ui = useInterfaceText();
  const [activeSectionId, setActiveSectionId] = useState(
    reviewTarget.sectionId ??
      project.prdSections.find((section) =>
        section.requirementIds.includes(reviewTarget.requirementId ?? ""),
      )?.id ??
      project.prdSections[0]?.id ??
      "",
  );
  const [selectedId, setSelectedId] = useState(
    reviewTarget.requirementId ?? project.requirements[0]?.id ?? "",
  );
  const [filter, setFilter] = useState("All requirements");
  const [dirty, setDirty] = useState(false);
  const [description, setDescription] = useState(
    project.requirements.find(
      (requirement) => requirement.id === reviewTarget.requirementId,
    )?.description ??
      project.requirements[0]?.description ??
      "",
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
      !window.confirm(ui("Discard unsaved edits and open another requirement?"))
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
          eyebrow={ui("Requirements generation & review")}
          title={ui(`${artifactLabel} workspace`)}
          description={ui(
            `The ${artifactLabel} will appear here after source review and clarification.`,
          )}
        />
        <Card>
          <EmptyState
            icon="clipboard"
            title={ui(`Generate the ${artifactLabel} first`)}
            action={
              <Button
                variant="primary"
                icon="arrow-right"
                onClick={() => onNavigate("readiness")}
              >
                {ui(" Continue discovery ")}
              </Button>
            }
          >
            {ui(
              " Your source analysis and clarification answers are saved. Finish the discovery decision, then hand off to the authoring agent. ",
            )}
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="screen screen--wide" data-testid="prd-workspace-screen">
      <ScreenHeader
        eyebrow={ui(`${artifactLabel} document / Version ${project.version}`)}
        title={project.prdTitle}
        description={ui(
          `Read the complete ${artifactLabel} below. Use the section index to jump anywhere.`,
        )}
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
                  ? ui("Open epics & stories")
                  : ui("Generate epics & stories")}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon="download"
                onClick={() => onNavigate("exports")}
              >
                {ui(" Download signed-off ")}
                {artifactLabel}
              </Button>
            )
          ) : (
            <Button
              variant="primary"
              icon="shield"
              onClick={() => onNavigate("quality-review")}
            >
              {ui(" Continue to Quality Review ")}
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
          {ui(" Start new version ")}
        </Button>
        <div className="version-control">
          <StatusChip
            label={ui(`${artifactLabel} document`)}
            tone="teal"
            icon="clipboard"
          />
          <span>{ui("Version")}</span>
          <button
            type="button"
            onClick={() => onNavigate("run-history")}
            aria-label={ui("Open version and audit history")}
          >
            {ui(" v")}
            {project.version} <Icon name="chevron-down" size={14} />
          </button>
          <StatusChip label={project.approval} />
          <span>
            {project.prdSections.length} {ui(" generated sections")}
          </span>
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
            {ui(
              `Review ${conflictCount} unresolved conflict${conflictCount === 1 ? "" : "s"}`,
            )}
          </Button>
        ) : null}
      </div>

      <div
        className={`prd-layout ${citationOpen ? "" : "prd-layout--drawer-closed"}`}
      >
        <aside
          className="prd-sections"
          aria-label={ui(`${artifactLabel} sections`)}
        >
          <div className="prd-pane-head">
            <div>
              <p className="eyebrow">{ui("DOCUMENT")}</p>
              <h2>
                {artifactLabel} {ui(" sections")}
              </h2>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label={ui("Search sections")}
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
                    title={ui(displayStatus)}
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
                {completedSectionCount} / {includedSections.length}{" "}
                {ui(" included sections ")}
              </span>
              <strong>{sectionCompletion}%</strong>
            </div>
            <ProgressBar
              value={sectionCompletion}
              label={ui(`${artifactLabel} section completion`)}
            />
          </div>
        </aside>

        <section
          className="prd-editor"
          aria-label={ui(`Complete ${artifactLabel} document`)}
        >
          <div className="prd-editor__head">
            <div>
              <p className="eyebrow">
                {ui("COMPLETE ")}
                {artifactLabel}
              </p>
              <h2>{project.prdTitle}</h2>
              <p>
                {ui(" Version ")}
                {project.version} / {ui(project.approval)} /{" "}
                {project.prdSections.length} {ui(" sections ")}
              </p>
            </div>
            <p className="draft-review-guidance">
              {approved
                ? ui("Approved by the named reviewer")
                : ui(
                    "Review this complete first draft, expand its sources, and leave feedback before sign-off.",
                  )}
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
                  tabIndex={-1}
                  className={`prd-document-section ${contentChanged ? "prd-document-section--changed" : ""}`}
                  key={section.id}
                >
                  <div className="prd-section-heading">
                    <div>
                      <p className="eyebrow">
                        {ui(" SECTION ")}
                        {sectionIndex + 1} {ui(" OF")}{" "}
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
                            {(
                              project.workspace
                                ? project.workspace.quality.status ===
                                  "reviewed"
                                : project.hasQualityReport
                            )
                              ? ui("Quality")
                              : ui("Draft quality")}
                            : {ui(quality.rating)} / {quality.scorePercent}%
                          </summary>
                          <ul>
                            {quality.criteria.map((criterion) => (
                              <li key={criterion.label}>
                                {criterion.passed ? "✓" : ui("Needs work:")}{" "}
                                {ui(criterion.label)}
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
                              {ui(" Review ")}
                              {id}
                            </Button>
                          ))}
                        </details>
                      ) : (
                        <span className="section-quality-pending">
                          {ui(" Quality review pending ")}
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
                              {ui(" Fix with QA agent ")}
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
                            {ui(" Edit section ")}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {contentChanged && change ? (
                    <details className="section-version-change">
                      <summary>
                        {change.kind === "Added"
                          ? ui("New content")
                          : ui("Content changed")}{" "}
                        {ui(" in v")}
                        {project.version} {ui(" / inspect changes ")}
                      </summary>
                      <VersionChanges changes={[change]} />
                    </details>
                  ) : null}
                  {editingSection ? (
                    <div className="prd-section-editor">
                      <label>
                        <span>{ui("Section content")}</span>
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
                          {ui(" Cancel ")}
                        </Button>
                        <Button
                          variant="primary"
                          icon="check"
                          busy={busy === "SAVE_PRD"}
                          disabled={!sectionContent.trim()}
                          onClick={() => void saveSection(section)}
                        >
                          {ui(" Save section ")}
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
                        {ui(" Requirements ")}
                        <span>{requirements.length}</span>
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
                              <h5>{ui("Acceptance criteria")}</h5>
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
                                  {displayMetadata(citation)}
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
                {ui(" SECTION ")}
                {(activeSection?.order ?? 0) + 1} {ui(" OF")}{" "}
                {project.prdSections.length}
              </p>
              <h2>{activeSection?.title ?? `${artifactLabel} section`}</h2>
              <p>
                {ui(" Content from ")}
                {artifactLabel} {ui(" version ")}
                {project.version}.
              </p>
            </div>
            {sectionRequirements.length ? (
              <label className="compact-select">
                <Icon name="filter" size={15} />
                <select
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  aria-label={ui("Filter requirements")}
                >
                  <option value="All requirements">
                    {ui("All requirements")}
                  </option>
                  <option value="Source-backed">{ui("Source-backed")}</option>
                  <option value="Human-approved">{ui("Human-approved")}</option>
                  <option value="Inferred">{ui("Inferred")}</option>
                  <option value="Conflicting">{ui("Conflicting")}</option>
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
                      ? ui("Optional, not included")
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
                  label={ui(
                    `${activeSection.requirementIds.length} linked requirement${activeSection.requirementIds.length === 1 ? "" : "s"}`,
                  )}
                  tone="neutral"
                />
              </div>
              <div className="prd-document-copy">{activeSection.content}</div>
            </article>
          ) : (
            <EmptyState icon="clipboard" title={ui("No generated sections")}>
              {ui(" Generate the ")}
              {artifactLabel} {ui(" again to create its document sections. ")}
            </EmptyState>
          )}

          {sectionRequirements.length ? (
            <div
              className="requirement-tabs"
              role="tablist"
              aria-label={ui("Requirements linked to this section")}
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
                  aria-label={ui("More requirement actions")}
                >
                  <Icon name="more" />
                </button>
              </header>
              {selectedRequirement.status === "Inferred" ? (
                <div className="inference-banner">
                  <Icon name="warning" size={16} />
                  <span>
                    <strong>{ui("Inferred content.")}</strong>{" "}
                    {ui(
                      " No authoritative citation supports this requirement yet. Confirm or remove before approval. ",
                    )}
                  </span>
                </div>
              ) : null}
              {selectedRequirement.status === "Human-approved" ? (
                <div className="inference-banner inference-banner--approved">
                  <Icon name="check" size={16} />
                  <span>
                    <strong>{ui("Human-approved assumption.")}</strong>{" "}
                    {ui(
                      " The approval record explicitly accepts this item for the final",
                    )}{" "}
                    {artifactLabel}.
                  </span>
                </div>
              ) : null}
              {selectedRequirement.status === "Conflicting" ? (
                <div className="inference-banner inference-banner--danger">
                  <Icon name="warning" size={16} />
                  <span>
                    <strong>{ui("Conflicting evidence.")}</strong>{" "}
                    {ui(
                      " Retention duration is deliberately unresolved and blocks approval. ",
                    )}
                  </span>
                </div>
              ) : null}
              <label className="editable-title">
                <span>{ui("Requirement title")}</span>
                <input defaultValue={selectedRequirement.title} readOnly />
              </label>
              <label className="editable-content">
                <span>{ui("Description")}</span>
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
                  <h3>{ui("Acceptance criteria")}</h3>
                  <span>
                    {selectedRequirement.criteria.length} {ui(" criteria")}
                  </span>
                </div>
                <ol>
                  {selectedRequirement.criteria.map((criterion, index) => (
                    <li key={criterion}>
                      <span>{index + 1}</span>
                      <textarea
                        rows={2}
                        defaultValue={criterion}
                        readOnly
                        aria-label={ui(`Acceptance criterion ${index + 1}`)}
                      />
                    </li>
                  ))}
                </ol>
              </div>
              <div className="citation-block">
                <div className="block-heading">
                  <h3>{ui("Source evidence")}</h3>
                  <span>
                    {selectedRequirement.citations.length} {ui(" citations")}
                  </span>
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
                        {displayMetadata(citation)}
                        <Icon name="external" size={12} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline">
                    <Icon name="warning" size={15} />{" "}
                    {ui(" No source citation. This requirement is inferred. ")}
                  </p>
                )}
              </div>
              <footer className="editor-savebar">
                <span>
                  {approved ? (
                    <>
                      <Icon name="check" size={15} />{" "}
                      {ui(" Final approved version ")}
                    </>
                  ) : dirty ? (
                    <>
                      <span className="status-dot status-dot--warning" />{" "}
                      {ui(" Unsaved changes ")}
                    </>
                  ) : (
                    <>
                      <Icon name="check" size={15} />{" "}
                      {ui(" All changes saved ")}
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
                      {ui(" Discard ")}
                    </Button>
                    <Button
                      variant="primary"
                      icon="check"
                      busy={busy === "SAVE_PRD"}
                      disabled={!dirty}
                      onClick={() => void savePrd()}
                      data-testid="save-prd"
                    >
                      {ui(" Save changes ")}
                    </Button>
                  </div>
                ) : null}
              </footer>
            </article>
          ) : sectionRequirements.length ? (
            <EmptyState icon="filter" title={ui("No matching requirements")}>
              {ui(" Change the active filter to see requirements. ")}
            </EmptyState>
          ) : null}
        </section>

        <aside
          className="evidence-drawer"
          aria-label={ui("Source evidence and review details")}
        >
          <div className="evidence-tabs">
            <button
              className={drawerTab === "evidence" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("evidence")}
            >
              {ui(" Evidence ")}
              <span>{selectedRequirement?.citations.length ?? 0}</span>
            </button>
            <button
              className={drawerTab === "findings" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("findings")}
            >
              {ui(" Findings ")}
              <span>{relatedFindings.length}</span>
            </button>
            <button
              className={drawerTab === "history" ? "active" : ""}
              type="button"
              onClick={() => setDrawerTab("history")}
            >
              {ui(" History ")}
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={ui("Close evidence drawer")}
              onClick={() => setCitationOpen(false)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="evidence-content">
            {drawerTab === "evidence" ? (
              <>
                <p className="eyebrow">{ui("SUPPORTING SOURCE")}</p>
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
                          <Icon name="link" size={13} />{" "}
                          {displayMetadata(citation)}
                        </button>
                      ))}
                    </div>
                    {evidenceSource && evidenceChunk ? (
                      <>
                        <div className="evidence-source">
                          <span className="file-tile">{ui("SRC")}</span>
                          <div>
                            <strong>{evidenceSource.name}</strong>
                            <small>
                              {evidenceSource.id} /{" "}
                              {ui(evidenceSource.authority)}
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
                        title={ui("Stored citation could not be resolved")}
                      >
                        {ui(
                          " Open the source library to inspect the available document chunks. ",
                        )}
                      </EmptyState>
                    )}
                    <Button
                      className="button--full"
                      icon="external"
                      onClick={() => onNavigate("sources")}
                    >
                      {ui(" Open source library ")}
                    </Button>
                  </>
                ) : (
                  <EmptyState
                    icon="link"
                    title={ui("This requirement is explicitly inferred")}
                    action={
                      <Button onClick={() => onNavigate("sources")}>
                        {ui(" View source library ")}
                      </Button>
                    }
                  >
                    {ui(
                      " No source citation is attached. Keep it visible as an assumption or edit the ",
                    )}
                    {artifactLabel} {ui(" before sign-off. ")}
                  </EmptyState>
                )}
              </>
            ) : drawerTab === "findings" ? (
              <>
                <p className="eyebrow">{ui("RELATED QA FINDINGS")}</p>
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
                          <strong>{ui(finding.title)}</strong>
                          <FindingNarrative
                            project={project}
                            finding={finding}
                            field="explanation"
                          />
                          {finding.remediation ? (
                            <FindingNarrative
                              project={project}
                              finding={finding}
                              field="proposedRemediation"
                            />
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
                                {ui(" Fix with QA agent ")}
                              </Button>
                            ) : null}
                            <Button
                              onClick={() =>
                                onNavigate("quality-review", {
                                  findingId: finding.id,
                                })
                              }
                            >
                              {ui(" Open in quality review ")}
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState icon="check" title={ui("No related QA findings")}>
                    {ui(
                      " This requirement and section have no recorded review items. ",
                    )}
                  </EmptyState>
                )}
              </>
            ) : (
              <>
                <p className="eyebrow">{ui("AGENT RUN HISTORY")}</p>
                {project.runs.length ? (
                  <div className="drawer-history-list">
                    {project.runs.slice(0, 6).map((run, index) => (
                      <article key={`${run.id}-${index}`}>
                        <span className="metric-icon metric-icon--blue">
                          <Icon name="sparkle" size={14} />
                        </span>
                        <div>
                          <strong>{ui(run.operation)}</strong>
                          <small>
                            {run.model} / {run.duration} / {ui(run.status)}
                          </small>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon="history" title={ui("No agent runs yet")}>
                    {ui(
                      " Agent activity will appear after the first workflow step. ",
                    )}
                  </EmptyState>
                )}
                <Button
                  className="button--full"
                  icon="external"
                  onClick={() => onNavigate("run-history")}
                >
                  {ui(" Open full run history ")}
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
            <Icon name="link" size={16} /> {ui(" Evidence ")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function QualityReviewScreen({
  onReviewAndFix,
  reviewTarget,
  operationError,
  project,
  busy,
  persona,
  onAction,
  onApprove,
  onNavigate,
  onEvidenceNavigate,
}: ScreenProps) {
  const ui = useInterfaceText();
  const { language } = useInterfaceLanguage();
  const [selectedHumanFinding, setHumanFinding] = useState<FindingItem | null>(
    null,
  );
  const [dismissedDecision, setDismissedDecision] =
    useState<ReviewTarget | null>(null);
  const humanFinding =
    selectedHumanFinding ??
    (reviewTarget.openDecision && dismissedDecision !== reviewTarget
      ? (project.findings.find(
          (finding) =>
            finding.id === reviewTarget.findingId &&
            finding.status === "Open" &&
            finding.humanJudgmentRequired,
        ) ?? null)
      : null);
  function closeHumanDecision() {
    setHumanFinding(null);
    setDismissedDecision(reviewTarget);
  }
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
    humanOwnedFindings.length === 0 &&
    (project.workspace
      ? project.workspace.approvalReady
      : project.state === "HUMAN_REVIEW" &&
        openFindings.length === 0 &&
        criticalCount === 0 &&
        revisionFindingIds.length === 0 &&
        overall >= project.qualityThreshold &&
        uncitedRequirements.length === 0);
  const approved = project.approval === "Approved";
  const approvalDecision = project.canonical
    ? evaluatePrdApproval(project.canonical)
    : null;
  const approvalReasons =
    approvalDecision && !approvalDecision.allowed
      ? approvalDecision.reasons
      : (project.workspace?.approvalBlockers.map((gap) => gap.detail) ?? []);
  const qualityActions =
    project.canonical && project.workspace ? (
      <QualityActions
        canonicalProject={project.canonical}
        language={language}
        quality={project.workspace.quality}
        onNavigate={onEvidenceNavigate}
        onReassess={!approved ? () => void onAction("RUN_REVIEW") : undefined}
        busy={Boolean(busy)}
      />
    ) : null;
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

  async function confirmHumanFinding(finding: FindingItem, rationale: string) {
    const saved = await onAction("OVERRIDE_BLOCKER", {
      findingId: finding.id,
      rationale,
      actorId: persona.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
      actorDisplayName: persona,
    });
    if (saved) closeHumanDecision();
    return saved;
  }

  if (!project.hasPrd) {
    return (
      <div className="screen" data-testid="quality-review-screen">
        <ScreenHeader
          eyebrow={ui("Requirements generation & review")}
          title={ui("Domain Quality Guide review")}
          description={ui(
            `Quality checks start after the drafting agent creates the ${artifactLabel}.`,
          )}
        />
        {qualityActions}
        <Card data-testid="quality-scorecard">
          <EmptyState
            icon="shield"
            title={ui(`Generate the ${artifactLabel} before reviewing it`)}
            action={
              <Button
                variant="primary"
                icon="arrow-right"
                onClick={() => onNavigate("readiness")}
              >
                {ui(" Continue discovery ")}
              </Button>
            }
          >
            {ui(
              " Your analysis and human answers are saved. Complete the discovery handoff, generate the draft, then run the independent review. ",
            )}
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (
    !project.hasQualityReport ||
    project.workspace?.quality.status === "provisional"
  ) {
    return (
      <div className="screen" data-testid="quality-review-screen">
        <ScreenHeader
          eyebrow={ui("Requirements generation & review")}
          title={ui("Domain Quality Guide review")}
          description={ui(
            `Run the required checks against this ${artifactLabel} version.`,
          )}
        />
        {qualityActions}
        <Button
          data-testid="run-quality-review"
          disabled={Boolean(busy)}
          busy={busy === "RUN_REVIEW"}
          onClick={() => void onAction("RUN_REVIEW")}
        >
          {ui("Run QA review agent")}
        </Button>
        <Card data-testid="quality-scorecard">
          <EmptyState
            icon="shield"
            title={ui("QA review agent is ready")}
            action={
              <Button
                variant="primary"
                icon="sparkle"
                busy={busy === "REVIEW_AND_FIX"}
                disabled={Boolean(busy)}
                data-testid={
                  project.demoShortcutsEnabled
                    ? "review-and-fix"
                    : "review-quality-primary"
                }
                onClick={
                  project.demoShortcutsEnabled
                    ? onReviewAndFix
                    : () => void onAction("RUN_REVIEW")
                }
              >
                {ui(
                  project.demoShortcutsEnabled
                    ? "Review and apply safe corrections"
                    : "Run QA review agent",
                )}
              </Button>
            }
          >
            {ui(
              " This pass checks traceability, testability, contradictions, and missing non-functional requirements before human approval. ",
            )}
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="screen" data-testid="quality-review-screen">
      <ScreenHeader
        eyebrow={ui("Requirements generation & review")}
        title={ui("Domain Quality Guide review")}
        description={ui(
          "The critic and citation agents check template fidelity, source traceability, bank specificity, testability, and control gaps.",
        )}
      />

      {humanFinding ? (
        <HumanFindingDecision
          error={operationError}
          finding={humanFinding}
          demo={project.demoShortcutsEnabled}
          busy={busy === "OVERRIDE_BLOCKER"}
          onCancel={closeHumanDecision}
          onConfirm={(rationale) =>
            confirmHumanFinding(humanFinding, rationale)
          }
        />
      ) : null}
      {qualityActions}
      {!approved && approvalReasons.length > 0 ? (
        <Card
          id="quality-approval-requirements"
          data-testid="quality-approval-requirements"
          tabIndex={-1}
        >
          <h2>{ui("What still prevents approval")}</h2>
          <p>
            {ui(
              "Complete the listed requirements. Reopening this screen does not resolve them or repeat the review.",
            )}
          </p>
          <ul>
            {approvalReasons.map((reason) => (
              <li key={reason}>{ui(reason)}</li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card
        className="quality-hero quality-hero--actions"
        data-testid="quality-scorecard"
      >
        <div className="quality-hero__summary">
          <div className="chip-row">
            <StatusChip
              label={
                approved
                  ? ui("Approved")
                  : revisionAvailable
                    ? ui("Revision required")
                    : humanOwnedFindings.length
                      ? ui("Human decision required")
                      : revisionRequired
                        ? ui("Human review required")
                        : approvalReady
                          ? ui("Ready for approval")
                          : ui("Review approval requirements")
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
                        : approvalReady
                          ? "success"
                          : "warning"
              }
            />
            <StatusChip
              label={ui(`Reviewed v${project.version}`)}
              tone="info"
            />
          </div>
          <h2>
            {approved
              ? ui(`The ${artifactLabel} has named-reviewer sign-off`)
              : revisionAvailable
                ? ui(
                    `${revisionFindingIds.length} finding${revisionFindingIds.length === 1 ? " is" : "s are"} ready to fix`,
                  )
                : humanOwnedFindings.length
                  ? ui(
                      `${humanOwnedFindings.length} human decision${humanOwnedFindings.length === 1 ? " remains" : "s remain"}`,
                    )
                  : revisionRequired
                    ? ui("The remaining findings need a human decision")
                    : approvalReady
                      ? ui(
                          "The current draft is ready for App Owner / Product Owner sign-off",
                        )
                      : ui("Review the remaining approval requirements")}
          </h2>
          <p>
            {approved
              ? ui(
                  "The AI checks are complete and the remaining human-owned decisions are recorded in the approval audit.",
                )
              : revisionAvailable
                ? ui(
                    `Apply the suggested fixes, then inspect the revised ${artifactLabel} before sign-off.`,
                  )
                : humanOwnedFindings.length
                  ? ui(
                      `Open the affected ${artifactLabel} content, implement the recommendation, and review the updated result before sign-off.`,
                    )
                  : revisionRequired
                    ? ui(
                        "No automated edit is safe for these items. Review the findings below and record the accountable owner's decision.",
                      )
                    : ui(
                        "Automated checks are complete. A named App Owner or Product Owner remains responsible for the final score and sign-off.",
                      )}
          </p>
          <div className="quality-counts">
            <span>
              <strong className="text-danger">{criticalCount}</strong>
              {ui("Critical ")}
            </span>
            <span>
              <strong className="text-warning">
                {countBySeverity("High")}
              </strong>
              {ui(" High ")}
            </span>
            <span>
              <strong>{countBySeverity("Medium")}</strong>
              {ui("Medium ")}
            </span>
            <span>
              <strong>{countBySeverity("Low")}</strong>
              {ui("Low ")}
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
                <small>{ui("QA REMEDIATION AGENT")}</small>
                <strong>{ui("Citation & remediation agent")}</strong>
              </div>
            </div>
            <StatusChip label={qaAgentStatus} tone={qaAgentTone} />
            <p data-testid="qa-remediation-status">{ui(qaAgentSummary)}</p>
            {qaAgentRun ? (
              <div className="quality-agent__model">
                <span>{ui("QA model")}</span>
                <strong data-testid="qa-agent-model">{qaAgentRun.model}</strong>
              </div>
            ) : null}
          </div>
          {approved ? (
            downstreamDeliveryEnabled ? (
              <Button onClick={() => onNavigate("jira-backlog")}>
                {ui(" Open epics & stories ")}
              </Button>
            ) : (
              <Button icon="download" onClick={() => onNavigate("exports")}>
                {ui(" Download signed-off ")}
                {artifactLabel}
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
              {ui(" Fix ")}
              {revisionFindingIds.length} {ui(" finding ")}
              {revisionFindingIds.length === 1 ? "" : ui("s")}{" "}
              {ui(" with QA agent ")}
            </Button>
          ) : approvalReady && !humanOwnedFindings.length ? (
            <Button
              variant="secondary"
              icon="check"
              data-testid="signoff-brd-from-quality"
              disabled={Boolean(busy)}
              busy={busy === "OPEN_APPROVAL"}
              onClick={onApprove}
            >
              {ui(" Approve ")}
              {artifactLabel}
            </Button>
          ) : citationRepairReady ? (
            <Button
              variant="primary"
              icon="check"
              busy={busy === "SAVE_PRD"}
              data-testid="prepare-and-approve-brd"
              onClick={() => void prepareApproval()}
            >
              {ui(" Prepare & approve ")}
              {artifactLabel}
            </Button>
          ) : humanOwnedFindings[0] ? (
            <Button
              variant="primary"
              icon="check"
              busy={busy === "OVERRIDE_BLOCKER"}
              data-testid="confirm-human-finding-from-quality"
              onClick={() => setHumanFinding(humanOwnedFindings[0]!)}
            >
              {ui(" Confirm decision and continue ")}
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
              {ui(" Review open items ")}
            </Button>
          ) : project.state === "HUMAN_REVIEW" ? (
            <Button
              data-testid="review-approval-requirements"
              onClick={() => {
                const requirements = document.getElementById(
                  "quality-approval-requirements",
                );
                requirements?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                });
                requirements?.focus({ preventScroll: true });
              }}
            >
              {ui(" Review approval requirements ")}
            </Button>
          ) : null}
        </div>
      </Card>

      <section id="review-findings" className="findings-section">
        <div className="section-title findings-header">
          <div>
            <p className="eyebrow">{ui("OPEN ITEMS")}</p>
            <h2>{ui("Review findings")}</h2>
            <p>
              {ui(
                " See what needs attention, why it matters, and who must decide. ",
              )}
            </p>
          </div>
          <div className="findings-controls">
            <span className="findings-count">
              <strong>{openFindings.length}</strong> {ui(" open ")}
            </span>
            <label className="compact-select">
              <Icon name="filter" size={15} />
              <span className="sr-only">
                {ui("Filter findings by severity")}
              </span>
              <select
                aria-label={ui("Filter findings by severity")}
                value={severity}
                onChange={(event) => setSeverity(event.target.value)}
              >
                <option value="All severities">{ui("All severities")}</option>
                <option value="Critical">{ui("Critical")}</option>
                <option value="High">{ui("High")}</option>
                <option value="Medium">{ui("Medium")}</option>
                <option value="Low">{ui("Low")}</option>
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
                            ? ui("Human decision")
                            : ui("Safe to revise")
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
                  <h3>{ui(finding.title)}</h3>
                  <FindingNarrative
                    project={project}
                    finding={finding}
                    field="explanation"
                  />
                  <div className="finding-recommendation">
                    <strong>{ui("Recommended resolution")}</strong>
                    <FindingNarrative
                      project={project}
                      finding={finding}
                      field="proposedRemediation"
                    />
                  </div>
                  {editing && target ? (
                    <div
                      className="prd-section-editor finding-inline-editor"
                      data-testid={`inline-finding-editor-${finding.id}`}
                    >
                      <label>
                        <span>
                          {ui("Edit ")}
                          {target.label} {ui(" directly")}
                        </span>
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
                          {ui(" Cancel ")}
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
                          {ui(" Save directly to ")}
                          {artifactLabel}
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
                      {ui(" Fix with QA agent ")}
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
                      {editing ? ui("Close editor") : ui("Edit here")}
                    </Button>
                  ) : null}
                  {finding.status === "Open" &&
                  finding.humanJudgmentRequired ? (
                    <Button
                      variant="primary"
                      busy={busy === "OVERRIDE_BLOCKER"}
                      data-testid={`confirm-finding-${finding.id}`}
                      onClick={() => setHumanFinding(finding)}
                    >
                      {ui(" Confirm and continue ")}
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
                ? ui("No findings match this filter")
                : ui("No open findings")
            }
          >
            {openFindings.length
              ? ui("Choose another severity to review the remaining findings.")
              : ui(
                  "AI remediation is complete and human-owned decisions are recorded in the approval history.",
                )}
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
  const ui = useInterfaceText();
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
        eyebrow={ui("Deliver / Epics and stories")}
        title={ui("Jira backlog")}
        description={ui(
          "Epics and stories generated from the approved PRD. Publishing requires separate confirmation.",
        )}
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
              {copied === "all" ? ui("Copied all") : ui("Copy all stories")}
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
                ? ui("Backlog generated")
                : ui("Generate from approved PRD")}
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
              <StatusChip label={ui("Blocked")} tone="danger" />
              <StatusChip label={ui("Human review required")} tone="warning" />
            </div>
            <h2>{ui("Approve the PRD before generating Jira items")}</h2>
            <p>
              {ui(" Resolve critical findings, review version ")}
              {project.version}
              {ui(
                ", and approve it first. This keeps the backlog tied to the approved PRD. ",
              )}
            </p>
            <ul>
              <li>
                <Icon name="check" />
                {ui(" PRD available ")}
              </li>
              <li>
                <Icon name={criticalCount ? "warning" : "check"} />
                {criticalCount} {ui(" critical finding ")}
                {criticalCount === 1 ? "" : ui("s")} {ui(" open ")}
              </li>
              <li>
                <Icon name="close" />
                {ui(" Human approval incomplete ")}
              </li>
            </ul>
          </div>
          <div>
            {canApprove ? (
              <Button
                variant="primary"
                disabled={Boolean(busy)}
                busy={busy === "OPEN_APPROVAL"}
                onClick={onApprove}
              >
                {ui(" Approve this version ")}
              </Button>
            ) : null}
            <Button onClick={() => onNavigate("quality-review")}>
              {ui(" Review findings ")}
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
                <small>{ui("Epics")}</small>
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
                <small>{ui("Stories")}</small>
              </div>
            </Card>
            <Card>
              <span className="metric-icon metric-icon--teal">
                <Icon name="link" />
              </span>
              <div>
                <strong>100%</strong>
                <small>{ui("Requirement links")}</small>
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
                <small>{ui("Items approved")}</small>
              </div>
            </Card>
          </div>

          <div className="jira-banner">
            <div>
              <Icon name="check" size={18} />
              <span>
                <strong>
                  {ui("Generated from PRD v")}
                  {project.version}
                </strong>{" "}
                {ui(
                  " / Parent-first ordering validated / All items labelled for human review ",
                )}
              </span>
            </div>
            <StatusChip label={ui("Draft backlog")} tone="warning" />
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
                  {ui(" Hierarchy ")}
                </button>
                <button
                  type="button"
                  className={view === "table" ? "active" : ""}
                  onClick={() => setView("table")}
                >
                  <Icon name="activity" size={15} />
                  {ui(" Table ")}
                </button>
              </div>
              <div>
                <label className="search-field">
                  <Icon name="search" size={15} />
                  <input
                    aria-label={ui("Search backlog")}
                    placeholder={ui("Search work items")}
                  />
                </label>
                <Button variant="quiet" icon="filter">
                  {ui(" Filter ")}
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
                        {ui(" Epic ")}
                      </span>
                      <div>
                        <strong>{epic.summary}</strong>
                        <small>
                          {epic.id} /{" "}
                          {
                            project.jira.filter(
                              (item) => item.parent === epic.id,
                            ).length
                          }{" "}
                          {ui(" stories ")}
                        </small>
                      </div>
                      <StatusChip label={ui("Draft")} tone="info" />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={ui(`Copy ${epic.summary}`)}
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
                                {ui(" Story ")}
                              </span>
                              <span>
                                <strong>{story.summary}</strong>
                                <small>
                                  {story.id} / {ui(story.priority)}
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
                                  <h4>{ui("Description")}</h4>
                                  <p>
                                    {ui(" Implements ")}
                                    {story.summary.toLowerCase()}{" "}
                                    {ui(" from the approved PRD. ")}
                                  </p>
                                  <h4>{ui("Acceptance criteria")}</h4>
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
                                    <small>{ui("Source requirements")}</small>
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
                                    <small>{ui("Labels")}</small>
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
                                      ? ui("Copied")
                                      : ui("Copy story")}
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
                      <th>{ui("Type")}</th>
                      <th>{ui("External ID")}</th>
                      <th>{ui("Summary")}</th>
                      <th>{ui("Parent")}</th>
                      <th>{ui("Priority")}</th>
                      <th>{ui("Review")}</th>
                      <th>
                        <span className="sr-only">{ui("Actions")}</span>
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
                        <td>{ui(item.priority)}</td>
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
                            aria-label={ui(`Copy ${item.id}`)}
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
                <h2>{ui("Validate before delivery")}</h2>
                <p>
                  {ui(
                    " Dry run checks field mapping, parent relationships, ADF payloads, and configuration without writing to Jira. ",
                  )}
                </p>
              </div>
            </div>
            <div>
              <StatusChip
                label={ui("Jira write disabled")}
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
                {dryRunPassed ? ui("Dry run passed") : ui("Run Jira dry run")}
              </Button>
              <a
                className="button button--primary"
                href={`/api/projects/${encodeURIComponent(project.id)}/exports/jira-csv`}
                data-testid="download-jira-csv"
                download
              >
                <Icon name="download" size={16} />
                {ui(" Download CSV ")}
              </a>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ExportsScreen({ project, onNavigate }: ScreenProps) {
  const ui = useInterfaceText();
  const [query, setQuery] = useState("");
  const [downloadKind, setDownloadKind] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const { language } = useInterfaceLanguage();
  const visible = matchingExports(language, query);
  async function downloadAnalysis(kind: string) {
    if (downloadKind) return;
    setDownloadKind(kind);
    setDownloadError(null);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/exports/${kind}`,
      );
      if (!response.ok) {
        const body = (await response.json()) as ApiEnvelope;
        throw new Error(
          apiMessage(body, "The analysis document could not be downloaded."),
        );
      }
      const blob = await response.blob();
      const filename =
        response.headers
          .get("content-disposition")
          ?.match(/filename="([^"]+)"/)?.[1] ??
        `analysis-document.${kind === "analysis-docx" ? "docx" : "pdf"}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setDownloadError(
        reason instanceof Error
          ? reason.message
          : "The analysis document could not be downloaded.",
      );
    } finally {
      setDownloadKind(null);
    }
  }
  return (
    <div className="screen" data-testid="exports-screen">
      <ScreenHeader
        eyebrow={ui("Deliver / Downloads")}
        title={ui("Exports")}
        description={ui(
          `Download files generated from the same signed-off ${artifactLabel} version.`,
        )}
        actions={
          <Button icon="history" onClick={() => onNavigate("run-history")}>
            {ui(" View export history ")}
          </Button>
        }
      />
      {downloadError ? (
        <div className="inline-alert inline-alert--warning" role="alert">
          <OperationMessage message={downloadError} />
        </div>
      ) : null}
      {downloadKind ? (
        <p role="status">{ui("Preparing analysis document download…")}</p>
      ) : null}
      <Card className="export-hero">
        <div className="export-hero__icon">
          <Icon name="archive" size={26} />
        </div>
        <div>
          <div className="chip-row">
            <StatusChip
              label={ui(`${artifactLabel} v${project.version}`)}
              tone="info"
            />
            <StatusChip label={project.approval} />
            <StatusChip label={ui("Schema v1.0")} tone="neutral" />
          </div>
          <h2>{ui("BAU handover package")}</h2>
          <p>
            {displayMetadata(project.name)}
            {ui(
              ": signed-off document, traceability, quality review, audit history, and run metrics from one canonical version. ",
            )}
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
          {ui(" Print export manifest ")}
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
            <strong>{ui("Review and approve this version to download")}</strong>
            <p>{ui(project.currentExportApproval.reason)}</p>
            <Button
              variant="quiet"
              onClick={() =>
                onNavigate(project.hasPrd ? "quality-review" : "readiness")
              }
            >
              {project.hasPrd
                ? ui("Review current version")
                : ui("Continue discovery")}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="export-toolbar">
        <div>
          <h2>{ui("Available downloads")}</h2>
          <span>
            {visible.length} {ui(" formats")}
          </span>
        </div>
        <label className="search-field">
          <Icon name="search" size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={ui("Find an export")}
            aria-label={ui("Find an export")}
          />
        </label>
      </div>
      <div className="export-list" data-testid="exports-list">
        {visible.map((item) => (
          <Card
            className={`export-row${item.kind.startsWith("analysis-") ? " export-row--analysis" : ""}`}
            key={item.kind}
          >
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
              <span>
                {ui("v")}
                {project.version}
              </span>
              <span>{ui("Generated on demand")}</span>
            </div>
            {project.currentExportApproval.allowed ? (
              <a
                className={
                  item.kind.startsWith("analysis-")
                    ? "button button--secondary"
                    : "icon-button"
                }
                aria-label={`${ui("Download")} ${item.title}${item.kind.startsWith("analysis-") ? ` ${item.format}` : ""}`}
                href={`/api/projects/${encodeURIComponent(project.id)}/exports/${item.kind}`}
                aria-disabled={
                  item.kind.startsWith("analysis-") && Boolean(downloadKind)
                    ? true
                    : undefined
                }
                onClick={
                  item.kind.startsWith("analysis-")
                    ? (event) => {
                        event.preventDefault();
                        void downloadAnalysis(item.kind);
                      }
                    : undefined
                }
                download
              >
                <Icon name="download" size={18} />
                {item.kind.startsWith("analysis-")
                  ? `${ui("Download")} ${item.format}`
                  : null}
              </a>
            ) : (
              <button
                className={
                  item.kind.startsWith("analysis-")
                    ? "button button--secondary"
                    : "icon-button"
                }
                type="button"
                disabled
                aria-label={`${ui("Download")} ${item.title}${item.kind.startsWith("analysis-") ? ` ${item.format}` : ""}`}
                title={ui(project.currentExportApproval.reason)}
              >
                <Icon name="lock" size={18} />
                {item.kind.startsWith("analysis-")
                  ? `${ui("Download")} ${item.format}`
                  : null}
              </button>
            )}
          </Card>
        ))}
      </div>
      {project.canonical?.prd &&
      visible.some((item) => item.kind.startsWith("analysis-")) ? (
        <AnalysisDocumentPreview
          key={`${project.id}-${project.version}-${project.canonical.metadata.updatedAt}`}
          projectId={project.id}
          language={language}
        />
      ) : null}
      {!visible.length ? (
        <EmptyState icon="search" title={ui("No exports found")}>
          {ui(" Try a broader search term. ")}
        </EmptyState>
      ) : null}
      {downstreamDeliveryEnabled ? (
        <div className="inline-alert">
          <Icon name="info" size={17} />
          <div>
            <strong>{ui("Client Jira configurations vary")}</strong>
            <p>
              {ui(
                " Confirm field names, issue types, allowed values, and hierarchy mapping before using a CSV or API payload in a client environment. ",
              )}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RunHistoryScreen({ project, busy, onStartNewVersion }: ScreenProps) {
  const ui = useInterfaceText();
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
        eyebrow={ui("System / Observability")}
        title={ui("Run history & metrics")}
        description={ui(
          "Review saved BRD versions, section changes, feedback, and workflow metrics.",
        )}
        actions={
          <>
            <Button
              icon="plus"
              onClick={onStartNewVersion}
              disabled={!project.hasPrd || Boolean(busy)}
              title={
                !project.hasPrd
                  ? ui(
                      "Complete the current intake and draft before starting another version.",
                    )
                  : undefined
              }
              data-testid="start-new-version"
            >
              {ui(" Start new version ")}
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
              {ui(" Download metrics ")}
            </Button>
          </>
        }
      />
      {!project.currentExportApproval.allowed ? (
        <p
          className="export-download-reason"
          data-testid="metrics-approval-lock"
        >
          {ui(project.currentExportApproval.reason)}{" "}
          {ui(" You can inspect saved drafts and metrics here. ")}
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
            <small>{ui("Recorded model runs")}</small>
            <strong>{project.runs.length}</strong>
            <p>
              <span className="text-success">
                {completedRuns} {ui(" completed")}
              </span>{" "}
              / {project.runs.length - completedRuns} {ui(" need review ")}
            </p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--teal">
            <Icon name="code" />
          </span>
          <div>
            <small>{ui("Total tokens")}</small>
            <strong>{tokenTotal.toLocaleString()}</strong>
            <p>{ui("Across recorded provider calls")}</p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--blue">
            <Icon name="clock" />
          </span>
          <div>
            <small>{ui("Median latency")}</small>
            <strong>
              {medianLatency.toFixed(1)} {ui(" s")}
            </strong>
            <p>
              {latencies.length} {ui(" measured model runs")}
            </p>
          </div>
        </Card>
        <Card className="metric-card metric-card--large">
          <span className="metric-icon metric-icon--coral">
            <Icon name="archive" />
          </span>
          <div>
            <small>{ui("Estimated model cost")}</small>
            <strong>${costTotal.toFixed(3)}</strong>
            <p>
              {project.mode === "Demo mode"
                ? ui("Configured model pricing")
                : ui("Provider-estimated usage")}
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
              <p className="eyebrow">{ui("EXECUTION LOG")}</p>
              <h2>{ui("Recent runs")}</h2>
            </div>
            <StatusChip
              label={ui("No raw source text logged")}
              tone="success"
              icon="shield"
            />
          </div>
          <div className="table-scroll">
            <table className="data-table run-table">
              <thead>
                <tr>
                  <th>{ui("Run")}</th>
                  <th>{ui("Operation")}</th>
                  <th>{ui("Model")}</th>
                  <th>{ui("Latency")}</th>
                  <th>{ui("Tokens")}</th>
                  <th>{ui("Cost")}</th>
                  <th>{ui("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {project.runs.map((item, index) => (
                  <tr
                    key={`${item.id}-${index}`}
                    className={run?.id === item.id ? "selected" : ""}
                  >
                    <td>
                      <button
                        type="button"
                        className="run-select"
                        aria-label={ui(`Inspect ${item.id}`)}
                        onClick={() => setRun(item)}
                      >
                        <code>{item.id}</code>
                        <small>{item.timestamp}</small>
                      </button>
                    </td>
                    <td>
                      <strong>{ui(item.operation)}</strong>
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
                  <p className="eyebrow">{ui("RUN DETAIL")}</p>
                  <h2>{run.id}</h2>
                </div>
                <StatusChip label={ui(run.status)} />
              </div>
              <dl className="detail-list">
                <div>
                  <dt>{ui("Operation")}</dt>
                  <dd>{ui(run.operation)}</dd>
                </div>
                <div>
                  <dt>{ui("Started")}</dt>
                  <dd>{run.timestamp}</dd>
                </div>
                <div>
                  <dt>{ui("Provider")}</dt>
                  <dd>{run.model}</dd>
                </div>
                <div>
                  <dt>{ui("Workflow step")}</dt>
                  <dd>{ui(run.step ?? run.operation)}</dd>
                </div>
                <div>
                  <dt>{ui("Latency")}</dt>
                  <dd>{run.duration}</dd>
                </div>
                <div>
                  <dt>{ui("Token usage")}</dt>
                  <dd>{run.tokens}</dd>
                </div>
                <div>
                  <dt>{ui("Estimated cost")}</dt>
                  <dd>{run.cost}</dd>
                </div>
                <div>
                  <dt>{ui("Call ID")}</dt>
                  <dd>{run.id}</dd>
                </div>
              </dl>
              <div className="inline-alert inline-alert--success">
                <Icon name="check" size={16} />
                <div>
                  <strong>{ui("Bounded execution")}</strong>
                  <p>{ui("Completed successfully.")}</p>
                </div>
              </div>
            </>
          ) : (
            <EmptyState icon="activity" title={ui("Select a run")}>
              {ui(" Choose a row to inspect its auditable metadata. ")}
            </EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}

function SettingsScreen({
  onResetDemo,
  project,
  onNavigate,
  onStartNewVersion,
  busy,
  persona,
  onActivateDemo,
}: ScreenProps & { persona: string; onActivateDemo: () => void }) {
  const ui = useInterfaceText();
  const [jiraEnabled] = useState(false);
  const liveMode = project.mode === "Live-model mode";
  const preparedExample =
    !!project.canonical && isPreparedBrdExample(project.canonical);
  const currentModel = liveMode
    ? (project.runs.find(
        (run) =>
          run.status === "Completed" && !/demo|fixture|mock/i.test(run.model),
      )?.model ?? "No live model run recorded")
    : "Deterministic fixture model";
  return (
    <div className="screen" data-testid="settings-screen">
      <ScreenHeader
        eyebrow={ui("System / Configuration")}
        title={ui("Settings")}
        description={ui(
          "Current model access, data handling, templates, and review configuration.",
        )}
      />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={ui("Settings sections")}>
          <a href="#settings-model">
            <Icon name="sparkle" />
            {ui("Model & mode")}
          </a>
          {downstreamDeliveryEnabled ? (
            <a href="#settings-jira">
              <Icon name="jira" />
              {ui("Jira connection")}
            </a>
          ) : null}
          <a href="#settings-role">
            <Icon name="user" />
            {ui("Roles and permissions")}
          </a>
          {project.demoShortcutsEnabled ? (
            <a href="#settings-reset">
              <Icon name="refresh" />
              {ui("Reset demonstration")}
            </a>
          ) : null}
        </nav>
        <div className="settings-main">
          <Card className="settings-section" id="settings-model">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="sparkle" />
              </span>
              <div>
                <h2>{ui("Model mode")}</h2>
                <p>
                  {ui(
                    "Model access is managed on the server. These values are read-only for every role.",
                  )}
                </p>
              </div>
              <StatusChip label={project.mode} tone="teal" />
            </div>
            {preparedExample ? (
              <div
                className="inline-alert"
                data-testid="prepared-example-mode-notice"
              >
                <Icon name="info" size={17} />
                <div>
                  <strong>{ui("Prepared example")}</strong>
                  <p>
                    {ui(
                      "This prepared example always uses fixed results without model calls, even when the server runs in live mode. Use Configure a new project below to work with live AI when it is enabled on the server.",
                    )}
                  </p>
                </div>
              </div>
            ) : null}
            <div
              className="choice-cards"
              aria-label={ui("Current execution mode")}
            >
              <div
                className={`choice-card ${!liveMode ? "choice-card--selected" : ""}`}
              >
                <span className="choice-card__icon">
                  <Icon name="shield" />
                </span>
                <span>
                  <strong>{ui("Demo mode")}</strong>
                  <small>
                    {ui("Deterministic fixtures, no external model calls")}
                  </small>
                </span>
                <StatusChip
                  label={
                    !liveMode ? ui("Active") : ui("Not active for this project")
                  }
                  tone={!liveMode ? "success" : "neutral"}
                />
                {liveMode ? (
                  <div className="settings-demo-activation">
                    <p id="demo-activation-description">
                      {ui(
                        "Open a separate prepared example and its presentation guide. Your current project and the server configuration are preserved. The example remains unapproved.",
                      )}
                    </p>
                    <Button
                      type="button"
                      variant="primary"
                      icon="layers"
                      onClick={onActivateDemo}
                      disabled={Boolean(busy)}
                      busy={busy === "PROJECT_CREATE"}
                      aria-describedby="demo-activation-description"
                      data-testid="activate-demo-mode"
                    >
                      {ui(
                        busy === "PROJECT_CREATE"
                          ? "Opening demo…"
                          : "Activate demo mode",
                      )}
                    </Button>
                  </div>
                ) : null}
              </div>
              <div
                className={`choice-card ${liveMode ? "choice-card--selected" : ""}`}
              >
                <span className="choice-card__icon">
                  <Icon name="sparkle" />
                </span>
                <span>
                  <strong>{ui("Live-model mode")}</strong>
                  <small>{ui("Requires a server-side provider key")}</small>
                </span>
                <StatusChip
                  label={
                    liveMode ? ui("Active") : ui("Not active for this project")
                  }
                  tone={liveMode ? "success" : "neutral"}
                />
              </div>
            </div>
            <dl
              className="detail-list"
              aria-label={ui("Model connection details")}
            >
              <div>
                <dt>{ui("Provider")}</dt>
                <dd>
                  {liveMode
                    ? ui("Server-managed model provider")
                    : ui("Demo provider")}
                </dd>
              </div>
              <div>
                <dt>
                  {liveMode ? ui("Last recorded live model") : ui("Model")}
                </dt>
                <dd>{ui(currentModel)}</dd>
              </div>
            </dl>
            <div className="inline-alert">
              <Icon name="settings" size={17} />
              <div>
                <strong>{ui("Project and interface options")}</strong>
                <p>
                  {ui(
                    "Configure a new project in Project setup. For an existing draft, start a new version to change scope, sources or document language. Use the header for interface language and role.",
                  )}
                </p>
                <div className="settings-project-actions">
                  <Button
                    variant="secondary"
                    onClick={() => onNavigate("project-setup")}
                  >
                    {ui("Configure a new project")}
                  </Button>
                  {project.hasPrd ? (
                    <Button variant="secondary" onClick={onStartNewVersion}>
                      {ui("Start new version")}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </Card>
          {downstreamDeliveryEnabled ? (
            <Card className="settings-section" id="settings-jira">
              <div className="section-heading">
                <span className="section-icon">
                  <Icon name="jira" />
                </span>
                <div>
                  <h2>{ui("Jira connection")}</h2>
                  <p>
                    {ui(
                      " Generic export and dry-run remain available without credentials. ",
                    )}
                  </p>
                </div>
                <StatusChip
                  label={ui("Jira write disabled")}
                  tone="neutral"
                  icon="lock"
                />
              </div>
              <div className="settings-status">
                <span className="settings-status__icon">
                  <Icon name="lock" size={22} />
                </span>
                <div>
                  <strong>{ui("External publication is off")}</strong>
                  <p>
                    {ui(
                      " A live Jira connection requires server-side credentials, an approved ",
                    )}
                    {artifactLabel}
                    {ui(
                      ", enabled configuration, and a second explicit confirmation immediately before writing. ",
                    )}
                  </p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={jiraEnabled}
                    readOnly
                    aria-label={ui("Enable Jira publication")}
                  />
                  <span />
                </label>
              </div>
              <div className="field-grid">
                <label className="field">
                  <span>{ui("Jira deployment")}</span>
                  <select disabled>
                    <option value="Not configured">
                      {ui("Not configured")}
                    </option>
                    <option value="Jira Cloud">{ui("Jira Cloud")}</option>
                  </select>
                </label>
                <label className="field">
                  <span>{ui("Project key")}</span>
                  <input value="ALTA" readOnly />
                </label>
              </div>
            </Card>
          ) : null}
          <Card className="settings-section" id="settings-role">
            <div className="section-heading">
              <span className="section-icon">
                <Icon name="user" />
              </span>
              <div>
                <h2>{ui("Roles and permissions")}</h2>
                <p>
                  {ui(
                    " Demonstrates workflow permissions only; this is not production security. ",
                  )}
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
                    <strong>{ui(item)}</strong>
                    <small>
                      {item === "App Owner"
                        ? ui("Generate and edit")
                        : item === "Product Owner"
                          ? ui("Approve business requirements")
                          : item === "Solutions Architect"
                            ? ui("Review architecture")
                            : item.startsWith("Risk")
                              ? ui("Review controls")
                              : item === "Administrator"
                                ? ui("Review configuration")
                                : item === "Scrum Master" ||
                                    item === "Engineering Partner"
                                  ? ui(
                                      "Coordinate participants and dependencies",
                                    )
                                  : ui("Contribute specialist evidence")}
                    </small>
                  </span>
                  {item === persona ? <Icon name="check" size={16} /> : null}
                </div>
              ))}
            </div>
            <div className="inline-alert">
              <Icon name="info" size={17} />
              <div>
                <strong>{ui("Production identity requirements")}</strong>
                <p>
                  {ui(
                    " Enterprise SSO, authoritative identity, and enforced RBAC are required before production use. ",
                  )}
                </p>
              </div>
            </div>
          </Card>
          {project.demoShortcutsEnabled ? (
            <Card className="danger-zone" id="settings-reset">
              <div>
                <span className="section-icon section-icon--danger">
                  <Icon name="refresh" />
                </span>
                <div>
                  <h2>{ui("Reset demo workspace")}</h2>
                  <p>
                    {ui(
                      " Restore the starter project and remove local workflow changes. ",
                    )}
                  </p>
                </div>
              </div>
              <Button
                variant="danger"
                busy={busy === "RESET_DEMO"}
                onClick={onResetDemo}
              >
                {ui("Reset demonstration")}
              </Button>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
