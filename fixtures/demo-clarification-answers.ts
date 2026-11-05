import type {
  CanonicalProject,
  ClarificationQuestion,
  SourceReference,
} from "@/lib/schemas";
import {
  DEMO_SOURCE_PACK,
  demoSourceSectionText,
} from "@/fixtures/demo-source-pack";

type FixtureAnswer = {
  en: string;
  es: string;
  evidence: readonly { documentId: string; section: string; quote: string }[];
};

const product = "src-alta-product-brief";
const controls = "src-alta-architecture-controls";
const operations = "src-alta-pilot-operations";
const scopeEvidence = {
  documentId: product,
  section: "1. Decision context",
  quote:
    "The pilot covers the mobile banking app for sole proprietors and Web PyME for legal representatives.",
};
const lifecycleEvidence = {
  documentId: controls,
  section: "5. Data lifecycle and deliberate source tension",
  quote: "The product brief proposes a 30-day document reuse window.",
};

/** Authored synthetic proposals, never policy or evidence of a person's approval. */
export const DEMO_CLARIFICATION_ANSWERS: Record<string, FixtureAnswer> = {
  problem: {
    en: "Applicants repeat document uploads when they switch channels. For this example, use one dossier_id per application and retrieve the same verified, eligible documents after authentication. Compare the pilot's duplicate-upload rate with its recorded baseline; this is a proposed outcome, not a measured benefit.",
    es: "Las personas repiten la carga de documentos al cambiar de canal. Para este ejemplo, usa un dossier_id por solicitud y recupera los mismos documentos verificados y vigentes tras la autenticación. Compara la tasa de cargas duplicadas del piloto con la referencia documentada; es un resultado propuesto, no un beneficio medido.",
    evidence: [
      {
        documentId: product,
        section: "1. Decision context",
        quote:
          "The proposed capability creates one traceable dossier, shows which documents have passed the agreed checks, and avoids asking for the same evidence again while that evidence is eligible for reuse.",
      },
    ],
  },
  scope: {
    en: "For this example, include mobile intake for sole proprietors, Web PyME for legal representatives, authenticated cross-channel resume, document status and the human exception queue. Exclude branch origination, credit decisions, KYC policy design and vendor selection. Branch exclusion is a proposed decision for the demonstration, requiring the presenter's confirmation.",
    es: "Para este ejemplo, incluye el alta móvil de personas físicas con actividad empresarial, Web PyME para representantes legales, la continuidad entre canales con autenticación, los estados documentales y la cola humana de excepciones. Excluye la originación en sucursal, las decisiones de crédito, el diseño de políticas KYC y la selección de proveedores. La exclusión de sucursal es una decisión propuesta para la demostración y requiere confirmación de quien presenta.",
    evidence: [
      scopeEvidence,
      {
        documentId: operations,
        section: "1. Pilot shape",
        quote:
          "Operations assumes branch-originated applications are not in the pilot until Laura Ortega records a scope decision.",
      },
    ],
  },
  outcomes: {
    en: "Use the source's proposed pilot targets: duplicate uploads at 15 percent or less against the 42 percent baseline, at least 70 percent of eligible cross-channel resumes without another copy, and median resume time below 3 minutes. These are synthetic targets to evaluate, not achieved results. Laura Ortega coordinates scope and Francisco Mendoza the pilot's business acceptance in the example.",
    es: "Usa las metas propuestas en la fuente: cargas duplicadas de 15 por ciento o menos frente a la referencia de 42 por ciento, al menos 70 por ciento de continuidades entre canales sin otra copia y mediana de reanudación menor a 3 minutos. Son metas sintéticas por evaluar, no resultados alcanzados. En el ejemplo, Laura Ortega coordina el alcance y Francisco Mendoza la aceptación de negocio del piloto.",
    evidence: [
      {
        documentId: product,
        section: "5. Measurable pilot outcomes",
        quote:
          "Reduce the duplicate-upload baseline from 42 percent to 15 percent or less for eligible pilot journeys.",
      },
    ],
  },
  application: {
    en: "Preserve one dossier_id linked to application_id and the authenticated party_key. Check for eligible verified documents before requesting an upload, display reuse or rejection reasons and record each state change. Route failed checks to Mesa Operativa PyME. The application coordinates this flow; it does not approve control exceptions.",
    es: "Conserva un dossier_id vinculado con application_id y el party_key autenticado. Comprueba si existen documentos verificados y vigentes antes de solicitar otra carga, muestra los motivos de reutilización o rechazo y registra cada cambio de estado. Envía los controles fallidos a Mesa Operativa PyME. La aplicación coordina el recorrido; no aprueba excepciones de control.",
    evidence: [
      {
        documentId: product,
        section: "7. Product requirements",
        quote:
          "Before requesting an upload, the solution must check whether an eligible verified document already exists in the current dossier.",
      },
    ],
  },
  architecture: {
    en: "Keep dossier metadata and states in Expediente Único API, authentication in Identity Hub MX, encrypted binaries in Gestor Documental PyME and indeterminate checks in the human operations queue. Use authenticated interfaces, idempotent verification events and checksum validation. Review these source-backed boundaries with the Solutions Architect; this proposal does not constitute architecture approval.",
    es: "Mantén los metadatos y estados en Expediente Único API, la autenticación en Identity Hub MX, los archivos cifrados en Gestor Documental PyME y los controles indeterminados en la cola humana de operaciones. Usa interfaces autenticadas, eventos de verificación idempotentes y validación de checksum. Revisa estos límites documentados con Solutions Architect; esta propuesta no constituye una aprobación de arquitectura.",
    evidence: [
      {
        documentId: controls,
        section: "1. Proposed service boundary",
        quote:
          "The Expediente Único API owns dossier state and document metadata.",
      },
    ],
  },
  performance: {
    en: "Carry the source's pilot targets into the draft: dossier create/retrieve P95 at or below 1.2 seconds, upload-start P95 at or below 1.5 seconds, scan P95 within 60 seconds, operations handoff within 5 minutes, API availability 99.9 percent and sustained load of 35 requests per second for 30 minutes. Treat these as proposed targets requiring validation, not observed performance.",
    es: "Incorpora las metas del piloto documentadas: creación o consulta del expediente con P95 de hasta 1.2 segundos, inicio de carga con P95 de hasta 1.5 segundos, análisis de archivo con P95 dentro de 60 segundos, envío a operaciones dentro de 5 minutos, disponibilidad de API de 99.9 por ciento y carga sostenida de 35 solicitudes por segundo durante 30 minutos. Son objetivos por validar, no rendimiento observado.",
    evidence: [
      {
        documentId: controls,
        section: "3. Service-level objectives",
        quote: "P95 at or below 1.2 seconds",
      },
    ],
  },
  controls: {
    en: "Require malware scanning before viewing, encryption, least-privilege access and SHA-256 integrity checks. Logs must exclude document content, tax identifiers and tokens. Failed or indeterminate controls go to authorized human review. Keep the reuse trigger, working-copy deletion and audit-retention decision explicit for Product Owner and the control owners; this proposed response does not replace their approval.",
    es: "Exige análisis antimalware antes de visualizar, cifrado, acceso de mínimo privilegio y comprobaciones de integridad SHA-256. Los registros deben excluir documentos, identificadores fiscales y tokens. Los controles fallidos o indeterminados pasan a revisión humana autorizada. Mantén explícita la decisión sobre inicio de reutilización, borrado de copias y conservación de auditoría para Product Owner y responsables de control; esta respuesta propuesta no sustituye su aprobación.",
    evidence: [
      {
        documentId: controls,
        section: "4. Non-negotiable controls for the pilot",
        quote:
          "Every uploaded binary must pass malware scanning before verification or human viewing.",
      },
      lifecycleEvidence,
    ],
  },
  retention: {
    en: "For this demonstration only, propose that the 30-day reuse window starts at verified_at and applies within the same active application. A final decision ends reuse eligibility; temporary working copies are deleted within 24 hours of that decision. Audit metadata is separate and its retention schedule remains subject to the records owner's documented policy. Product Owner and risk, privacy and records owners must validate this interpretation before real use. This reconciles the two source proposals without claiming either already defines an approved policy.",
    es: "Solo para esta demostración, se propone iniciar la ventana de reutilización de 30 días en verified_at y limitarla a la misma solicitud activa. Una decisión final termina la posibilidad de reutilizar; las copias temporales se eliminan dentro de las 24 horas siguientes. Los metadatos de auditoría son independientes y su conservación queda sujeta a la política documentada del responsable de registros. Product Owner y responsables de riesgo, privacidad y registros deben validar esta interpretación antes de su uso real. Así se concilian las propuestas de ambas fuentes sin afirmar que ya constituyen una política aprobada.",
    evidence: [
      lifecycleEvidence,
      {
        documentId: product,
        section: "8. Open decisions for discovery",
        quote:
          "Does the 30-day reuse window begin at dossier creation, last upload, or verification? Owner: Mariana Robles with Laura Ortega.",
      },
    ],
  },
};

function fixtureKey(question: ClarificationQuestion): string | undefined {
  const ids: Record<string, string> = {
    "cq-core-problem": "problem",
    "cq-scope-boundaries": "scope",
    "cq-channel": "scope",
    "cq-performance": "performance",
    "cq-retention": "retention",
  };
  if (ids[question.questionId]) return ids[question.questionId];
  if (
    question.purpose === "Contradiction" &&
    /reuse|reutiliza|retention|retenci[oó]n|working.cop|copias temporales/i.test(
      question.question,
    )
  )
    return "retention";
  if (question.purpose !== "Stakeholder input") return undefined;
  if (
    ["App Owner", "Secondary App Owner", "Business Analyst"].includes(
      question.targetRole,
    )
  )
    return "application";
  if (question.targetRole === "Product Owner") return "outcomes";
  if (
    [
      "Solutions Architect",
      "Architect",
      "Tech Lead",
      "Service Owner",
      "Service Reliability Lead",
    ].includes(question.targetRole)
  )
    return "architecture";
  if (
    [
      "Risk Control Assurer",
      "Risk Control Specialist",
      "Risk or Control Reviewer",
    ].includes(question.targetRole)
  )
    return "controls";
  return undefined;
}

export function curatedDemoClarification(
  project: CanonicalProject,
  question: ClarificationQuestion,
  language: CanonicalProject["metadata"]["outputLanguage"],
) {
  const fixture = DEMO_CLARIFICATION_ANSWERS[fixtureKey(question) ?? ""];
  if (!fixture) return null;
  const sourceReferences: SourceReference[] = [];
  for (const evidence of fixture.evidence) {
    const frozenSource = DEMO_SOURCE_PACK.find(
      (entry) => entry.id === evidence.documentId,
    );
    const frozenSection = frozenSource?.sections.find(
      (entry) => entry.heading === evidence.section,
    );
    const frozenText = frozenSection
      ? demoSourceSectionText(frozenSection)
      : undefined;
    // Examples use isolated IDs. Resolve only one exact frozen passage in the
    // included source pack, then cite its actual project-local identifiers.
    const candidates = project.sources
      .filter(
        (source) =>
          source.filename === frozenSource?.filename &&
          source.included &&
          source.extractionStatus === "Extracted",
      )
      .flatMap((source) =>
        source.chunks
          .filter(
            (chunk) =>
              chunk.text === frozenText && chunk.text.includes(evidence.quote),
          )
          .map((chunk) => ({ source, chunk })),
      );
    if (candidates.length !== 1) return null;
    const { source, chunk } = candidates[0]!;
    sourceReferences.push({
      documentId: source.documentId,
      chunkId: chunk.chunkId,
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
      shortEvidenceSnippet: evidence.quote,
      sourceAuthority: source.authority,
    });
  }
  return {
    suggestion:
      language === "Spanish"
        ? `Ejemplo de demo / Respuesta propuesta: ${fixture.es}`
        : `Demo example / Proposed response: ${fixture.en}`,
    basis: "Proposed assumption" as const,
    rationale:
      language === "Spanish"
        ? "Borrador curado para la demostración, basado en los fragmentos citados. Las decisiones propuestas requieren revisión humana y no demuestran aprobación de una política ni participación de los responsables mencionados."
        : "Curated draft for the demonstration, grounded in the cited passages. Proposed decisions require human review and do not establish policy approval or participation by the named owners.",
    sourceReferences,
  };
}
