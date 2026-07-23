import type { PRDDocument, Requirement, SourceReference } from "@/lib/schemas";

function sourceMarker(reference: SourceReference): string {
  const page = reference.pageNumber ? ` p.${reference.pageNumber}` : "";
  const section = reference.sectionHeading
    ? ` section:${reference.sectionHeading}`
    : "";
  return `[${reference.documentId}/${reference.chunkId}${page}${section}]`;
}

function sourceEvidence(reference: SourceReference): string {
  return `${sourceMarker(reference)} ${reference.shortEvidenceSnippet.replace(/\s+/g, " ")}`;
}

function requirementMarkdown(requirement: Requirement): string {
  const support = requirement.inference
    ? "INFERRED: confirmation required"
    : requirement.sourceReferences.map(sourceMarker).join(" ");
  const criteria = requirement.acceptanceCriteria.length
    ? requirement.acceptanceCriteria
        .map((criterion) => `  - ${criterion.statement}`)
        .join("\n")
    : "  - MISSING: acceptance criteria required";
  return [
    `#### ${requirement.requirementId}: ${requirement.title}`,
    "",
    `**${requirement.status} · ${requirement.priority} · ${requirement.category} · ${requirement.humanApprovalStatus}**`,
    "",
    requirement.requirementStatement,
    "",
    `Rationale: ${requirement.rationale}`,
    "",
    `Sources: ${support}`,
    "",
    "Acceptance criteria:",
    criteria,
  ].join("\n");
}

export function prdToMarkdown(prd: PRDDocument): string {
  const notice =
    prd.status === "Approved"
      ? "HUMAN-APPROVED"
      : "DRAFT: human review required";
  const sections = [...prd.sections]
    .sort((a, b) => a.order - b.order)
    .map((section) => {
      const requirements = section.requirementIds
        .map((id) =>
          prd.requirements.find(
            (requirement) => requirement.requirementId === id,
          ),
        )
        .filter((requirement): requirement is Requirement =>
          Boolean(requirement),
        );
      return [
        `## ${section.title}`,
        "",
        section.content || "MISSING: no source-backed content is available.",
        ...(requirements.length
          ? ["", requirements.map(requirementMarkdown).join("\n\n")]
          : []),
      ].join("\n");
    });
  const questions = prd.openQuestions.map(
    (question) =>
      `- **${question.status}:** ${question.question}${question.answer ? ` Answer: ${question.answer}` : ""}`,
  );
  const decisions = prd.decisions.map(
    (decision) =>
      `- **${decision.status}: ${decision.title}.** ${decision.decision} (${decision.rationale})`,
  );
  return [
    `# ${prd.title}`,
    "",
    `> ${notice}`,
    "",
    `- Version: ${prd.version}`,
    `- Status: ${prd.status}`,
    `- Language: ${prd.language}`,
    `- Template: ${prd.templateId}`,
    `- Prompt: ${prd.promptVersion}`,
    `- Updated: ${prd.updatedAt}`,
    "",
    ...sections,
    "",
    "## Open questions",
    "",
    ...(questions.length ? questions : ["- None recorded."]),
    "",
    "## Decision log",
    "",
    ...(decisions.length ? decisions : ["- No decisions recorded."]),
    "",
    "## Source appendix",
    "",
    ...prd.sourceAppendix.map((documentId) => `- ${documentId}`),
    "",
  ].join("\n");
}

const technicalRequirementCategories = new Set<Requirement["category"]>([
  "Non-functional",
  "Data",
  "Integration",
  "Security",
  "Privacy",
  "Regulatory or control",
  "Operational",
  "Observability",
  "Accessibility",
]);

const technicalSectionIds = new Set([
  "service-requirements",
  "data-requirements",
  "systems-and-integrations",
  "security-privacy-regulatory-controls",
  "dependencies-and-constraints",
  "risks-and-mitigations",
  "business-acceptance-criteria",
  "constraints",
  "non-functional-requirements",
  "integration-requirements",
  "architecture-and-technology-context",
  "security-privacy-and-control-requirements",
  "dependencies",
  "acceptance-and-release-criteria",
]);

const technicalTerms =
  /\b(?:api|architecture|data|database|event|integration|interface|latency|logging|monitoring|observability|performance|privacy|recovery|retention|security|service|system|technical|technology|throughput)\b/i;

function technicalRequirementMarkdown(requirement: Requirement): string {
  const sources = requirement.sourceReferences.length
    ? requirement.sourceReferences.map(sourceEvidence).join("\n  - ")
    : "No source marker recorded.";
  const criteria = requirement.acceptanceCriteria.length
    ? requirement.acceptanceCriteria
        .map((criterion) => `  - ${criterion.statement}`)
        .join("\n")
    : "  - No acceptance criterion recorded.";
  return [
    `### ${requirement.requirementId}: ${requirement.title}`,
    "",
    `- Category: ${requirement.category}`,
    `- Priority: ${requirement.priority}`,
    `- Status: ${requirement.status}`,
    `- Evidence classification: ${requirement.inference ? "Inferred, confirmation required" : "Source-backed"}`,
    "",
    requirement.requirementStatement,
    "",
    "Acceptance criteria:",
    criteria,
    "",
    "Source markers:",
    `  - ${sources}`,
  ].join("\n");
}

export function prdToTechnicalRequirementsAnnexMarkdown(
  prd: PRDDocument,
): string {
  const requirements = prd.requirements.filter((requirement) =>
    technicalRequirementCategories.has(requirement.category),
  );
  const requirementIds = new Set(
    requirements.map((requirement) => requirement.requirementId),
  );
  const sections = [...prd.sections]
    .filter(
      (section) =>
        technicalSectionIds.has(section.sectionId) ||
        technicalTerms.test(section.title),
    )
    .sort((left, right) => left.order - right.order)
    .map((section) => {
      const sources = section.sourceReferences.length
        ? section.sourceReferences.map(sourceEvidence).join("\n  - ")
        : "No section-level source marker recorded.";
      return [
        `### ${section.title}`,
        "",
        section.content || "No content recorded in the canonical BRD.",
        "",
        "Source markers:",
        `  - ${sources}`,
      ].join("\n");
    });
  const questions = prd.openQuestions
    .filter(
      (question) =>
        ["Open", "Deferred"].includes(question.status) &&
        (question.affectedRequirementIds.some((id) => requirementIds.has(id)) ||
          technicalTerms.test(`${question.question} ${question.owner ?? ""}`)),
    )
    .map(
      (question) =>
        `- **${question.status}: ${question.openQuestionId}.** ${question.question} Owner: ${question.owner ?? "Not assigned"}. Affected requirements: ${question.affectedRequirementIds.join(", ") || "None recorded"}.`,
    );
  const decisions = prd.decisions
    .filter(
      (decision) =>
        decision.status === "Proposed" &&
        technicalTerms.test(
          `${decision.title} ${decision.decision} ${decision.rationale}`,
        ),
    )
    .map((decision) => {
      const sources = decision.sourceReferences.length
        ? decision.sourceReferences.map(sourceEvidence).join("; ")
        : "No source marker recorded.";
      return `- **${decision.status}: ${decision.title}.** ${decision.decision} Rationale: ${decision.rationale} Sources: ${sources}`;
    });
  const notice =
    prd.status === "Approved"
      ? "HUMAN-APPROVED BRD DERIVATION"
      : "DRAFT: human review required";

  return [
    `# ${prd.title}: Technical requirements annex`,
    "",
    `> ${notice}`,
    "",
    `This annex is a deterministic view of canonical BRD version ${prd.version}. It does not create a separate specification or target architecture.`,
    "",
    "## Relevant BRD sections",
    "",
    ...(sections.length
      ? sections
      : ["No technical section is recorded in the canonical BRD."]),
    "",
    "## Technical requirements and acceptance criteria",
    "",
    ...(requirements.length
      ? requirements.map(technicalRequirementMarkdown)
      : ["No technical requirement is recorded in the canonical BRD."]),
    "",
    "## Open technical decisions",
    "",
    ...(questions.length
      ? questions
      : ["- No open technical question recorded."]),
    ...(decisions.length ? ["", ...decisions] : []),
    "",
  ].join("\n");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export function prdToHtml(prd: PRDDocument): string {
  const requirements = new Map(
    prd.requirements.map((requirement) => [
      requirement.requirementId,
      requirement,
    ]),
  );
  const sections = [...prd.sections]
    .sort((a, b) => a.order - b.order)
    .map((section) => {
      const cards = section.requirementIds
        .map((id) => requirements.get(id))
        .filter((requirement): requirement is Requirement =>
          Boolean(requirement),
        )
        .map((requirement) => {
          const sources = requirement.inference
            ? '<span class="inferred">INFERRED: confirmation required</span>'
            : requirement.sourceReferences
                .map(
                  (reference) =>
                    `<code>${escapeHtml(sourceMarker(reference))}</code>`,
                )
                .join(" ");
          return `<article class="requirement"><h3>${escapeHtml(requirement.requirementId)}: ${escapeHtml(requirement.title)}</h3><p class="meta">${escapeHtml(requirement.category)} · ${escapeHtml(requirement.priority)} · ${escapeHtml(requirement.status)} · ${escapeHtml(requirement.humanApprovalStatus)}</p><p>${escapeHtml(requirement.requirementStatement)}</p><p><strong>Rationale:</strong> ${escapeHtml(requirement.rationale)}</p><p><strong>Sources:</strong> ${sources}</p><h4>Acceptance criteria</h4><ul>${requirement.acceptanceCriteria.map((criterion) => `<li>${escapeHtml(criterion.statement)}</li>`).join("") || "<li>MISSING</li>"}</ul></article>`;
        })
        .join("");
      return `<section><h2>${escapeHtml(section.title)}</h2><p>${escapeHtml(section.content || "MISSING")}</p>${cards}</section>`;
    })
    .join("");
  const notice =
    prd.status === "Approved"
      ? "HUMAN-APPROVED"
      : "DRAFT: human review required";
  return `<!doctype html><html lang="${prd.language === "Spanish" ? "es" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(prd.title)}</title><style>body{font:16px/1.55 system-ui,sans-serif;color:#17223b;max-width:960px;margin:auto;padding:3rem}h1,h2,h3{line-height:1.2}h2{border-bottom:2px solid #d8e0ec;padding-bottom:.4rem;margin-top:2.5rem}.notice{border:2px solid #9b5b00;background:#fff7e6;padding:1rem}.meta{color:#526077}.requirement{border:1px solid #d8e0ec;border-radius:8px;padding:1rem;margin:1rem 0;break-inside:avoid}.inferred{color:#9b3f00;font-weight:700}code{white-space:normal}@media print{body{padding:0}.requirement{border-color:#999}}</style></head><body><header><h1>${escapeHtml(prd.title)}</h1><p class="notice">${escapeHtml(notice)}</p><p>Version ${escapeHtml(prd.version)} · ${escapeHtml(prd.status)} · Updated ${escapeHtml(prd.updatedAt)}</p></header>${sections}<section><h2>Open questions</h2><ul>${prd.openQuestions.map((question) => `<li><strong>${escapeHtml(question.status)}:</strong> ${escapeHtml(question.question)}${question.answer ? ` Answer: ${escapeHtml(question.answer)}` : ""}</li>`).join("")}</ul></section><section><h2>Decision log</h2><ul>${prd.decisions.map((decision) => `<li><strong>${escapeHtml(decision.status)}: ${escapeHtml(decision.title)}</strong>. ${escapeHtml(decision.decision)}</li>`).join("")}</ul></section><section><h2>Source appendix</h2><ul>${prd.sourceAppendix.map((id) => `<li>${escapeHtml(id)}</li>`).join("")}</ul></section></body></html>`;
}
