import { randomUUID } from "node:crypto";
import { createDemoProject } from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { prepareAnalysisExampleDocument } from "@/fixtures/prepared-analysis-journeys";
import { CanonicalProjectSchema, type CanonicalProject } from "@/lib/schemas";
import { calculateQualityReport } from "@/lib/validation";
import {
  demoReadinessInLanguage,
  demoReviewFindingInLanguage,
} from "@/lib/workflow/operation-narrative-language";

import {
  preparedBrdExamplePrefix as prefix,
  preparedBrdExampleMarker as marker,
} from "@/lib/workflow/prepared-example-identity";
export { isPreparedBrdExample } from "@/lib/workflow/prepared-example-identity";

/** A new editable copy. The immutable source fixture and every other project are untouched. */
export function createPreparedBrdExample(
  language: "en" | "es",
  options: { projectId?: string; correlationId?: string } = {},
): CanonicalProject {
  const project = createDemoProject();
  if (language === "es") project.prd = createSpanishDemoBrd();
  project.prd = prepareAnalysisExampleDocument(project.prd!, project.sources);
  const token = randomUUID();
  const projectId = options.projectId ?? `${prefix}${token}`;
  if (!projectId.startsWith(prefix))
    throw new Error("Invalid prepared example project ID.");
  const now = new Date().toISOString();
  const identities = new Map<string, string>([
    [project.metadata.projectId, projectId],
  ]);
  const register = (value: string, kind: string) => {
    if (!identities.has(value))
      identities.set(value, `${kind}-example-${token}-${identities.size}`);
  };
  for (const source of project.sources) {
    register(source.documentId, "src");
    for (const chunk of source.chunks) register(chunk.chunkId, "chunk");
  }
  // Prompt versions are shared by their unique (name, version) identity.
  // Their original IDs keep this copy linked to the existing registry.
  register(project.prd!.documentId, "brd");
  if (project.readiness) register(project.readiness.analysisId, "readiness");
  // These are database-global IDs. Domain IDs (REQ-*, section IDs and finding
  // IDs) remain stable within their owning project and are used by the demo.
  const protectedTextKeys = new Set([
    "text",
    "content",
    "plainText",
    "shortEvidenceSnippet",
    "preview",
    "response",
    "rationale",
    "explanation",
  ]);
  function rebase(value: unknown, key = ""): unknown {
    if (typeof value === "string")
      return protectedTextKeys.has(key)
        ? value
        : (identities.get(value) ?? value);
    if (Array.isArray(value)) return value.map((item) => rebase(item, key));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([name, item]) => [name, rebase(item, name)]),
      );
    return value;
  }
  const copy = CanonicalProjectSchema.parse(rebase(project));
  copy.metadata.demoMode = true;
  copy.metadata.name =
    language === "es"
      ? "BRD de ejemplo / Alta Digital PyME"
      : "Example BRD / Alta Digital PyME";
  copy.metadata.outputLanguage = language === "es" ? "Spanish" : "English";
  copy.metadata.businessDomain =
    language === "es"
      ? "Alta de cuentas PyME entre canales en México"
      : "Cross-channel small-business account onboarding in Mexico";
  copy.metadata.targetRelease =
    language === "es" ? "Piloto - noviembre de 2026" : "Pilot - November 2026";
  copy.metadata.targetAudience =
    language === "es"
      ? [
          "Personas físicas con actividad empresarial",
          "Representantes legales",
          "Operaciones autorizadas",
        ]
      : [
          "Sole proprietors",
          "Legal representatives",
          "Authorized operations staff",
        ];
  copy.metadata.createdAt = now;
  copy.metadata.updatedAt = now;
  copy.prd!.createdAt = now;
  copy.prd!.updatedAt = now;
  copy.prd!.status = "Draft";
  copy.prd!.approval = null;
  copy.approvals = [];
  copy.modelUsage = [];
  copy.jiraWorkItems = [];
  copy.intakeArchives = [];
  copy.intakeConsistency = null;
  copy.intakeBlockers = [];
  copy.intakeDraftOverride = null;
  copy.draftFeedback = [];
  copy.workflowRuns = [
    {
      runId: `run-example-${token}`,
      projectId,
      state: "HUMAN_REVIEW",
      startedAt: now,
      completedAt: null,
      revisionCount: 0,
      blockedReason: null,
      transitions: [],
    },
  ];
  copy.prdVersions = [
    {
      versionId: `version-example-${token}`,
      projectId,
      version: copy.prd!.version,
      timestamp: now,
      actor: "Prepared example",
      changeReason: "Imported a prepared synthetic BRD for editing.",
      promptVersion: copy.prd!.promptVersion,
      model: null,
      relatedRunId: copy.workflowRuns[0]!.runId,
      previousVersionId: null,
      snapshot: structuredClone(copy.prd!),
    },
  ];
  copy.auditEvents = [
    {
      eventId: `audit-example-${token}`,
      projectId,
      runId: copy.workflowRuns[0]!.runId,
      previousState: null,
      newState: "HUMAN_REVIEW",
      timestamp: now,
      actorType: "System",
      actorId: "prepared-brd-example",
      reason:
        "Loaded a prepared synthetic BRD into its own editable workspace. No model call was made.",
      relatedArtifactVersion: copy.prd!.version,
      modelCallId: null,
      correlationId: options.correlationId ?? `corr-example-${token}`,
      metadata: { kind: marker, fixture: "Alta Digital PyME", language },
    },
  ];
  if (copy.readiness)
    copy.readiness = demoReadinessInLanguage(
      copy.readiness,
      copy.metadata.outputLanguage,
    );
  copy.reviewFindings = copy.reviewFindings.map((finding) =>
    demoReviewFindingInLanguage(finding, copy.metadata.outputLanguage),
  );
  const reminderFinding = copy.reviewFindings.find(
    (finding) => finding.findingId === "finding-unsupported-notification",
  );
  if (reminderFinding) {
    reminderFinding.affectedRequirementIds = [];
    reminderFinding.evidence = [
      language === "es"
        ? "El recordatorio opcional permanece como una pregunta abierta para el Product Owner; no forma parte de los requerimientos propuestos."
        : "The optional reminder remains an open Product Owner question; it is not part of the proposed requirements.",
    ];
  }
  copy.qualityReport = calculateQualityReport(copy, copy.reviewFindings);
  return CanonicalProjectSchema.parse(copy);
}
