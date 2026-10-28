import {
  defaultOnboardingDraft,
  type OnboardingDraft,
} from "@/lib/api/onboarding-schema";

/** Only generated prose may follow the UI locale; document settings never do. */
export const localizedOnboardingExampleFields = [
  "name",
  "businessDomain",
  "targetAudience",
  "targetRelease",
  "businessProblem",
  "outcomes",
  "inScope",
  "outOfScope",
  "sourcePlan",
  "qualityGuide",
] as const;
export type OnboardingExampleOwnership = Partial<
  Pick<OnboardingDraft, (typeof localizedOnboardingExampleFields)[number]>
>;

/** Record provenance when this tab generates a value, never by inspecting saved prose. */
export function captureOnboardingExampleOwnership(
  draft: OnboardingDraft,
): OnboardingExampleOwnership {
  return Object.fromEntries(
    localizedOnboardingExampleFields.map((key) => [
      key,
      structuredClone(draft[key]),
    ]),
  );
}

/** Refresh explicitly tracked defaults and leave edited or untracked content literal. */
export function localizeOwnedOnboardingExample(
  draft: OnboardingDraft,
  ownership: OnboardingExampleOwnership,
  language: "en" | "es",
): { draft: OnboardingDraft; ownership: OnboardingExampleOwnership } {
  const next = structuredClone(draft);
  const example = createOnboardingExample(language);
  const retained: OnboardingExampleOwnership = {};
  function localize<K extends keyof OnboardingExampleOwnership>(key: K) {
    if (
      key in ownership &&
      JSON.stringify(draft[key]) === JSON.stringify(ownership[key])
    ) {
      next[key] = structuredClone(example[key]);
      retained[key] = structuredClone(example[key]);
    }
  }
  for (const key of localizedOnboardingExampleFields) localize(key);
  return { draft: next, ownership: retained };
}

/** Editable synthetic context for the existing Alta Digital PyME demo corpus. */
export function createOnboardingExample(
  language: "en" | "es",
): OnboardingDraft {
  const t = (english: string, spanish: string) =>
    language === "es" ? spanish : english;
  return {
    ...structuredClone(defaultOnboardingDraft),
    outputLanguage: language === "es" ? "Spanish" : "English",
    name: t("Example / Alta Digital PyME", "Ejemplo / Alta Digital PyME"),
    product: "Alta Digital PyME / Expediente Único",
    businessDomain: t(
      "Small-business digital onboarding",
      "Alta digital de PyME",
    ),
    businessOwner: "Francisco Mendoza",
    productOwner: "Laura Ortega",
    targetAudience: [
      t("Sole proprietors", "Personas físicas con actividad empresarial"),
      t(
        "Legal representatives of small businesses",
        "Representantes legales de PyME",
      ),
      t("Operations reviewers", "Revisores de operaciones"),
    ],
    targetRelease: t(
      "Pilot / scope to be confirmed",
      "Piloto / alcance por confirmar",
    ),
    businessProblem: t(
      "Small-business applicants must upload the same documents again when moving between mobile and web. Operations teams lack a shared view of the dossier, document status and pending checks.",
      "Quienes solicitan una cuenta PyME vuelven a cargar documentos al cambiar entre la app y la web. Operaciones no tiene una vista compartida del expediente, el estado de los documentos y las revisiones pendientes.",
    ),
    outcomes: t(
      "Reduce repeated document uploads and let applicants resume the same dossier after authentication. Review the pilot targets in the product brief: duplicate uploads at 15% or less, at least 70% of eligible resumes without re-upload, and median resume time below 3 minutes.",
      "Reduce las cargas repetidas y permite retomar el mismo expediente después de autenticarte. Revisa las metas del piloto en el contexto del producto: cargas duplicadas de 15% o menos, al menos 70% de casos elegibles sin recarga y tiempo mediano para retomar menor a 3 minutos.",
    ),
    inScope: t(
      "Mobile intake for sole proprietors, Web PyME for legal representatives, authenticated cross-channel resume, document status and eligible reuse, and a traceable operations queue for exceptions.",
      "Alta en la app para personas físicas con actividad empresarial, Web PyME para representantes legales, continuidad entre canales con autenticación, estado y reutilización de documentos elegibles, y una cola de operaciones con trazabilidad para excepciones.",
    ),
    outOfScope: t(
      "Credit decisions, defining KYC policy, selecting document-analysis vendors and unattended approval of exceptions. Branch-assisted handoff remains a product-owner decision; do not assume it is approved for the pilot.",
      "Decisiones de crédito, definición de la política KYC, selección de proveedores de análisis documental y aprobación automática de excepciones. La atención asistida en sucursal sigue pendiente de decisión del responsable de producto; no se considera aprobada para el piloto.",
    ),
    sourcePlan: t(
      "Product brief, architecture and control standards, and pilot operations guide from the synthetic Alta Digital PyME corpus. Add or select the actual source files in Sources after setup.",
      "Contexto del producto, estándares de arquitectura y controles, y guía de operaciones del corpus sintético de Alta Digital PyME. Agrega o selecciona los archivos en Fuentes después de la configuración.",
    ),
    qualityGuide: t(
      "Use the standard BRD guide: clear scope, testable acceptance criteria, exact source citations, named decision owners, privacy controls and explicit unresolved questions. Confirm pilot targets and branch scope with the accountable owners.",
      "Usa la guía estándar del BRD: alcance claro, criterios de aceptación verificables, citas exactas, responsables de decisiones, controles de privacidad y preguntas pendientes explícitas. Confirma las metas del piloto y el alcance de sucursal con sus responsables.",
    ),
    qualityReviewer: "Mariana Robles",
  };
}

/** Fill gaps by request; preserve authored values, configured settings and progress. */
export function fillEmptyOnboardingFields(
  draft: OnboardingDraft,
  language: "en" | "es",
): OnboardingDraft {
  const next = structuredClone(draft);
  const example = createOnboardingExample(language);
  const textFields = [
    "name",
    "product",
    "businessDomain",
    "businessOwner",
    "productOwner",
    "businessProblem",
    "outcomes",
    "inScope",
    "outOfScope",
    "sourcePlan",
    "qualityGuide",
    "qualityReviewer",
  ] as const;
  for (const field of textFields) {
    if (!next[field].trim()) next[field] = example[field];
  }
  if (!next.targetRelease?.trim()) next.targetRelease = example.targetRelease;
  if (!next.targetAudience.some((value) => value.trim()))
    next.targetAudience = example.targetAudience;
  if (next.stakeholders.length === 0) next.stakeholders = example.stakeholders;
  return next;
}
