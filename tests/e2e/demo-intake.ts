import type { CanonicalProject } from "@/lib/schemas";

type Question = CanonicalProject["clarificationQuestions"][number];

/** Explicit test stakeholder decisions; these are proposals until the test user confirms them. */
export function demoIntakeAnswer(question: Question): string {
  if (question.purpose === "Problem challenge")
    return "Reduce duplicate dossier creation and repeated document uploads when PyME applicants move between mobile and Web PyME. The product brief describes the cross-channel continuity need; a shared dossier addresses that workflow problem.";
  if (question.purpose === "Scope")
    return "The pilot covers mobile and Web PyME onboarding, document validation, and the operations exception queue. The outcome is fewer repeated uploads and traceable case ownership. Branch-assisted handoff stays a separately documented release decision.";
  if (
    question.purpose === "Contradiction" ||
    /reuse|reusable|retention|30-day/i.test(question.question)
  )
    return "The reusable-document window starts after a complete validated upload, as confirmed by the Product Owner. Reuse eligibility and post-decision deletion are separate controls; the controls memo governs deletion and the Risk Control Assurer owns that obligation.";
  if (question.purpose === "Stakeholder input") {
    if (question.targetRole === "Solutions Architect")
      return "Identity Hub MX and Dossier API are the pilot integration boundaries. The technical overview provides the interfaces and service constraints; the Solutions Architect owns confirmation of environment access and operating targets.";
    if (question.targetRole === "Risk Control Assurer")
      return "The controls memo governs auditable access, consent, and post-decision deletion. The Risk Control Assurer confirms the policy obligations and the named approver for any documented exception.";
    if (question.targetRole === "App Owner")
      return "Applicants need to resume the same dossier across mobile and Web PyME. The App Owner maps repeated uploads, validation exceptions, and operations handoffs against the product brief and pilot operations plan.";
    return "The Product Owner prioritizes continuity of the shared dossier across mobile and Web PyME. Success is measured through fewer repeated uploads and traceable exception ownership within the agreed pilot release boundaries.";
  }
  if (question.targetRole === "Solutions Architect")
    return "The Solutions Architect confirms that Dossier API service targets and interfaces are governed by the technical overview, with named owners for environment access, retrieval performance, availability, and workload assumptions.";
  return "The Product Owner confirms that the product brief and pilot operations plan govern the shared-dossier workflow. Open exceptions retain a named accountable owner and are reviewed against the documented pilot release boundary.";
}
