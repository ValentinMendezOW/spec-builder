"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaultOnboardingDraft,
  OnboardingDraftSchema,
  type OnboardingDraft,
} from "@/lib/api/onboarding-schema";
import { activeTemplateId, artifactLabel } from "@/lib/product-scope";
import {
  onboardingUnknownTopics,
  recordOnboardingUnknown,
  type OnboardingUnknownTopic,
} from "@/lib/ux/onboarding-guidance";
import {
  createOnboardingExample,
  fillEmptyOnboardingFields,
  captureOnboardingExampleOwnership,
  localizedOnboardingExampleFields,
  localizeOwnedOnboardingExample,
  type OnboardingExampleOwnership,
} from "@/lib/ux/onboarding-example";
import "@/components/guided-onboarding.css";

type Language = "en" | "es";
type Step = OnboardingDraft["step"];
type SaveStatus = "loading" | "saving" | "saved" | "error" | "conflict";
type TextField = Exclude<
  keyof OnboardingDraft,
  "step" | "targetAudience" | "stakeholders" | "qualityThreshold"
>;

export const onboardingStorageKey = "specbuilder.onboarding-draft.v1";
// A remounted setup waits for its own previous navigation save before loading.
const pendingDraftSaves = new Map<string, Promise<boolean>>();
type UnsavedDraft = {
  draft: OnboardingDraft;
  revision: number | null;
  savedSnapshot: string | null;
  conflict: boolean;
};
// Unsaved text stays in this tab's memory during internal navigation, including
// a failed request. Only the random draft ID is placed in browser storage.
const unsavedDrafts = new Map<string, UnsavedDraft>();
// Ephemeral ownership belongs to this tab and revision. Reloaded/historical drafts
// have no ownership marker and are never inferred to be translatable examples.
const generatedExampleFields = new Map<
  string,
  { revision: number | null; fields: OnboardingExampleOwnership }
>();
export const onboardingSteps = [
  "problem",
  "outcomes",
  "scope",
  "stakeholders",
  "sources",
  "quality",
] as const satisfies readonly Step[];

/** Only presence needed for project creation; this never clears discovery gaps. */
export function firstIncompleteOnboardingStep(
  draft: OnboardingDraft,
): Step | null {
  if (
    !draft.name.trim() ||
    !draft.product.trim() ||
    !draft.businessDomain.trim() ||
    !draft.businessProblem.trim()
  )
    return "problem";
  if (
    !draft.outcomes.trim() ||
    !draft.targetAudience.some((item) => item.trim()) ||
    draft.targetAudience.length > 100 ||
    draft.targetAudience.some((item) => item.length > 200)
  )
    return "outcomes";
  if (!draft.inScope.trim()) return "scope";
  if (!draft.businessOwner.trim() || !draft.productOwner.trim())
    return "stakeholders";
  if (!draft.qualityReviewer.trim()) return "quality";
  return null;
}

/** Structured setup is context; actual uploads and human decisions retain their own flows. */
export function onboardingProjectInput(
  draft: OnboardingDraft,
): Record<string, unknown> {
  return {
    name: draft.name.trim(),
    product: draft.product.trim(),
    businessDomain: draft.businessDomain.trim(),
    businessOwner: draft.businessOwner.trim(),
    productOwner: draft.productOwner.trim(),
    targetAudience: draft.targetAudience
      .map((value) => value.trim())
      .filter(Boolean),
    targetRelease: draft.targetRelease?.trim() || null,
    outputLanguage: draft.outputLanguage,
    riskClassification: draft.riskClassification,
    prdTemplateId: activeTemplateId,
    technologyProfileId: draft.technologyProfileId,
    onboarding: draft,
  };
}

function message(language: Language, english: string, spanish: string) {
  return language === "es" ? spanish : english;
}

function validDraftId(value: string | null): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}

const roleLabels = {
  "Business Analyst": ["Business analyst", "Analista de negocio"],
  "Product Owner": ["Product owner", "Responsable de producto"],
  Architect: ["Architect", "Arquitecto/a"],
  "Risk or Control Reviewer": [
    "Risk or control reviewer",
    "Revisor/a de riesgos o controles",
  ],
} as const;

export interface GuidedOnboardingProps {
  language: Language;
  busy?: string | null;
  onCreateProject: (input: Record<string, unknown>) => Promise<boolean | void>;
}

export function GuidedOnboarding({
  language,
  busy = null,
  onCreateProject,
}: GuidedOnboardingProps) {
  const [draft, setDraft] = useState<OnboardingDraft>(() =>
    structuredClone(defaultOnboardingDraft),
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("loading");
  const [ready, setReady] = useState(false);
  const [validation, setValidation] = useState(false);
  const [creating, setCreating] = useState(false);
  const [exampleApplied, setExampleApplied] = useState(false);
  const [pendingNoteError, setPendingNoteError] = useState(false);
  const currentLanguage = useRef(language);
  const exampleOwnership = useRef<OnboardingExampleOwnership>({});
  const draftRef = useRef(draft);
  const draftId = useRef<string | null>(null);
  const revision = useRef<number | null>(null);
  const savedSnapshot = useRef<string | null>(null);
  const saveQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflict = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const rememberUnsaved = useCallback(() => {
    if (draftId.current) {
      unsavedDrafts.set(draftId.current, {
        draft: draftRef.current,
        revision: revision.current,
        savedSnapshot: savedSnapshot.current,
        conflict: conflict.current,
      });
      generatedExampleFields.set(draftId.current, {
        revision: revision.current,
        fields: structuredClone(exampleOwnership.current),
      });
    }
  }, []);

  useEffect(() => {
    currentLanguage.current = language;
  }, [language]);

  const t = (english: string, spanish: string) =>
    message(language, english, spanish);
  const labels: Record<Step, string> = {
    problem: t("Business problem", "Problema de negocio"),
    outcomes: t("Outcomes", "Resultados"),
    scope: t("Scope", "Alcance"),
    stakeholders: t("People", "Personas"),
    sources: t("Sources", "Fuentes"),
    quality: t("Quality Guide", "Guía de calidad"),
  };
  const stepIndex = onboardingSteps.indexOf(draft.step);
  const unknownTopics = onboardingUnknownTopics(draft, language);
  const recordedUnknowns = unknownTopics.filter((topic) => topic.recorded);
  const visibleUnknowns = recordedUnknowns.filter(
    (topic) => draft.step === "quality" || topic.step === draft.step,
  );
  const disabled =
    !ready || Boolean(busy) || creating || saveStatus === "conflict";

  const persist = useCallback((): Promise<boolean> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveQueue.current = saveQueue.current.then(async () => {
      if (!draftId.current || conflict.current) return false;
      const next = draftRef.current;
      const fingerprint = JSON.stringify(next);
      if (fingerprint === savedSnapshot.current) {
        if (draftId.current) unsavedDrafts.delete(draftId.current);
        setSaveStatus("saved");
        return true;
      }
      rememberUnsaved();
      if (!OnboardingDraftSchema.safeParse(next).success) {
        setSaveStatus("error");
        return false;
      }
      setSaveStatus("saving");
      try {
        const response = await fetch(`/api/onboarding/${draftId.current}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            draft: next,
            expectedRevision: revision.current,
          }),
          keepalive: true,
        });
        if (response.status === 409) {
          conflict.current = true;
          rememberUnsaved();
          setSaveStatus("conflict");
          return false;
        }
        if (!response.ok) throw new Error("Draft save failed");
        const body: unknown = await response.json();
        const data =
          body && typeof body === "object" && "data" in body ? body.data : null;
        if (
          !data ||
          typeof data !== "object" ||
          !("revision" in data) ||
          typeof data.revision !== "number" ||
          !Number.isInteger(data.revision)
        )
          throw new Error("Invalid draft response");
        revision.current = data.revision;
        savedSnapshot.current = fingerprint;
        rememberUnsaved();
        if (JSON.stringify(draftRef.current) === fingerprint) {
          if (draftId.current) unsavedDrafts.delete(draftId.current);
        } else rememberUnsaved();
        setSaveStatus(
          JSON.stringify(draftRef.current) === fingerprint ? "saved" : "saving",
        );
        return true;
      } catch {
        setSaveStatus("error");
        return false;
      }
    });
    if (draftId.current) {
      const currentId = draftId.current;
      const pending = saveQueue.current;
      pendingDraftSaves.set(currentId, pending);
      void pending.finally(() => {
        if (pendingDraftSaves.get(currentId) === pending)
          pendingDraftSaves.delete(currentId);
      });
    }
    return saveQueue.current;
  }, [rememberUnsaved]);

  const loadDraft = useCallback(
    async (discardUnsaved = false) => {
      setSaveStatus("loading");
      setReady(false);
      setExampleApplied(false);
      let cached: UnsavedDraft | undefined;
      try {
        let stored = localStorage.getItem(onboardingStorageKey);
        if (!validDraftId(stored)) {
          stored = crypto.randomUUID();
          localStorage.setItem(onboardingStorageKey, stored);
        }
        draftId.current = stored;
        await pendingDraftSaves.get(stored);
        cached = unsavedDrafts.get(stored);
        const response = await fetch(`/api/onboarding/${stored}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Draft load failed");
        const body: unknown = await response.json();
        const data =
          body && typeof body === "object" && "data" in body
            ? body.data
            : undefined;
        if (data === undefined) throw new Error("Invalid draft response");
        let next = createOnboardingExample(currentLanguage.current);
        let ownership = captureOnboardingExampleOwnership(next);
        if (data !== null) {
          if (
            typeof data !== "object" ||
            !("draft" in data) ||
            !("revision" in data) ||
            typeof data.revision !== "number" ||
            !Number.isInteger(data.revision)
          )
            throw new Error("Invalid draft response");
          next = OnboardingDraftSchema.parse(data.draft);
          revision.current = data.revision;
          savedSnapshot.current = JSON.stringify(next);
          const recorded = generatedExampleFields.get(stored);
          ownership =
            !discardUnsaved && recorded?.revision === data.revision
              ? structuredClone(recorded.fields)
              : {};
        } else {
          revision.current = null;
          savedSnapshot.current = null;
        }
        const remoteRevision = revision.current;
        if (cached && !discardUnsaved) {
          next = cached.draft;
          revision.current = cached.revision;
          savedSnapshot.current = cached.savedSnapshot;
          conflict.current =
            cached.conflict || cached.revision !== remoteRevision;
          const recorded = generatedExampleFields.get(stored);
          ownership =
            recorded?.revision === cached.revision
              ? structuredClone(recorded.fields)
              : {};
        } else {
          conflict.current = false;
          unsavedDrafts.delete(stored);
        }
        exampleOwnership.current = ownership;
        draftRef.current = next;
        setDraft(next);
        setReady(true);
        setSaveStatus(
          conflict.current
            ? "conflict"
            : (cached && !discardUnsaved) || data === null
              ? "saving"
              : "saved",
        );
        if (!conflict.current && ((cached && !discardUnsaved) || data === null))
          void persist();
      } catch {
        if (cached) {
          const recorded = draftId.current
            ? generatedExampleFields.get(draftId.current)
            : undefined;
          exampleOwnership.current =
            recorded?.revision === cached.revision
              ? structuredClone(recorded.fields)
              : {};
          draftRef.current = cached.draft;
          revision.current = cached.revision;
          savedSnapshot.current = cached.savedSnapshot;
          conflict.current = cached.conflict;
          setDraft(cached.draft);
          setReady(true);
        }
        setSaveStatus(cached?.conflict ? "conflict" : "error");
      }
    },
    [persist],
  );

  useEffect(() => {
    const startup = setTimeout(() => {
      void loadDraft();
    }, 0);
    const flush = () => {
      void persist();
    };
    window.addEventListener("pagehide", flush);
    const visibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const protectUnsaved = (event: BeforeUnloadEvent) => {
      if (
        draftId.current &&
        JSON.stringify(draftRef.current) !== savedSnapshot.current
      ) {
        rememberUnsaved();
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protectUnsaved);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearTimeout(startup);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", protectUnsaved);
      document.removeEventListener("visibilitychange", visibility);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void persist();
    };
  }, [loadDraft, persist, rememberUnsaved]);

  const update = useCallback(
    (
      patch: Partial<OnboardingDraft>,
      ownership?: OnboardingExampleOwnership,
    ) => {
      const next = { ...draftRef.current, ...patch };
      const retained = ownership ?? { ...exampleOwnership.current };
      if (!ownership)
        for (const key of localizedOnboardingExampleFields)
          if (key in patch) delete retained[key];
      exampleOwnership.current = retained;
      draftRef.current = next;
      rememberUnsaved();
      setDraft(next);
      setSaveStatus("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void persist();
      }, 300);
    },
    [persist, rememberUnsaved],
  );

  useEffect(() => {
    if (!ready || conflict.current) return;
    const timer = setTimeout(() => {
      const localized = localizeOwnedOnboardingExample(
        draftRef.current,
        exampleOwnership.current,
        language,
      );
      if (JSON.stringify(localized.draft) !== JSON.stringify(draftRef.current))
        update(localized.draft, localized.ownership);
    }, 0);
    return () => clearTimeout(timer);
  }, [language, ready, update]);

  function go(step: Step) {
    setValidation(false);
    setPendingNoteError(false);
    update({ step });
    void persist();
    requestAnimationFrame(() => heading.current?.focus());
  }

  function recordUnknown(topic: OnboardingUnknownTopic) {
    const next = recordOnboardingUnknown(draftRef.current, topic, language);
    setPendingNoteError(next === null);
    const field = unknownTopics.find((item) => item.id === topic)?.field;
    if (next && field) update({ [field]: next[field] });
  }

  function goToTopic(step: Step, field: string) {
    go(step);
    requestAnimationFrame(() =>
      document.getElementById(`onboarding-${field}`)?.focus(),
    );
  }

  async function nextStep() {
    const missing = firstIncompleteOnboardingStep(draftRef.current);
    if (missing === draft.step) {
      setValidation(true);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            ".guided-onboarding [aria-invalid='true']",
          )
          ?.focus(),
      );
      return;
    }
    const next = onboardingSteps[stepIndex + 1];
    if (next) go(next);
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = firstIncompleteOnboardingStep(draftRef.current);
    if (missing) {
      update({ step: missing });
      setValidation(true);
      requestAnimationFrame(() => heading.current?.focus());
      return;
    }
    if (!(await persist())) return;
    setCreating(true);
    try {
      const result = await onCreateProject(
        onboardingProjectInput(draftRef.current),
      );
      if (result !== false) {
        // Start a distinct intake next time; completed context is retained with the project.
        localStorage.removeItem(onboardingStorageKey);
        if (draftId.current) unsavedDrafts.delete(draftId.current);
        if (draftId.current) generatedExampleFields.delete(draftId.current);
      }
    } finally {
      setCreating(false);
    }
  }

  function field(
    name: TextField,
    label: string,
    options: {
      example?: string;
      hint?: string;
      required?: boolean;
      max?: number;
      multiline?: boolean;
    } = {},
  ) {
    const value = String(draft[name] ?? "");
    const invalid = validation && options.required && !value.trim();
    const props = {
      id: `onboarding-${name}`,
      name: name === "name" ? "projectName" : name,
      value,
      disabled,
      maxLength: options.max ?? 200,
      "aria-required": options.required || undefined,
      "aria-invalid": invalid || undefined,
      "aria-labelledby": `onboarding-${name}-label`,
      "aria-describedby":
        options.hint || options.example ? `onboarding-${name}-hint` : undefined,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => update({ [name]: event.target.value }),
    };
    return (
      <label className="guided-onboarding__field" htmlFor={props.id}>
        <span id={`onboarding-${name}-label`}>
          {label}
          {options.required ? (
            <span className="guided-onboarding__required">
              {" "}
              {t("(required)", "(obligatorio)")}
            </span>
          ) : null}
        </span>
        {options.multiline ? (
          <textarea {...props} rows={3} />
        ) : (
          <input {...props} />
        )}
        {options.hint || options.example ? (
          <small id={props["aria-describedby"]}>
            {options.hint}
            {options.hint && options.example ? " " : ""}
            {options.example
              ? `${t("For example:", "Por ejemplo:")} ${options.example}`
              : ""}
          </small>
        ) : null}
      </label>
    );
  }

  const statusText = {
    loading: t("Opening saved setup…", "Abriendo la configuración guardada…"),
    saving: t("Saving setup…", "Guardando la configuración…"),
    saved: t(
      "Setup saved. You can return later.",
      "Configuración guardada. Puedes volver más tarde.",
    ),
    error: t(
      "Setup could not be saved or loaded. Check field limits, keep this page open, and retry.",
      "No se pudo guardar o cargar la configuración. Revisa los límites de los campos, mantén esta página abierta y reintenta.",
    ),
    conflict: t(
      "This setup changed in another tab. Your entries are still here. Load the saved setup to continue.",
      "Esta configuración cambió en otra pestaña. Tus datos siguen aquí. Carga la versión guardada para continuar.",
    ),
  }[saveStatus];

  return (
    <section
      className="screen guided-onboarding"
      data-testid="project-setup-screen"
      aria-labelledby="guided-onboarding-title"
    >
      <header className="guided-onboarding__header">
        <div>
          <p className="guided-onboarding__eyebrow">
            {t("Ideation & definition", "Ideación y definición")}
          </p>
          <h1 id="guided-onboarding-title">
            {t(
              "A clear brief, one step at a time",
              "Un contexto claro, paso a paso",
            )}
          </h1>
          <p>
            {t(
              "Tell us what needs to change. You can refine the details with contributors before drafting.",
              "Cuéntanos qué debe cambiar. Podrás precisar los detalles con los participantes antes de redactar.",
            )}
          </p>
        </div>
        <p
          className={`guided-onboarding__save guided-onboarding__save--${saveStatus}`}
          role="status"
          aria-live="polite"
          data-testid="onboarding-save-status"
        >
          {statusText}
        </p>
      </header>
      <div className="guided-onboarding__example">
        <div>
          <strong>
            {t("An example to get started", "Un ejemplo para empezar")}
          </strong>
          <p>
            {t(
              "New setups include editable, synthetic Alta Digital PyME context. Saved entries stay as you wrote them. Example text is not source evidence or approval.",
              "Las nuevas configuraciones incluyen el ejemplo sintético y editable de Alta Digital PyME. Tus datos guardados se conservan. El texto del ejemplo no es evidencia ni aprobación.",
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            const before = draftRef.current;
            const filled = fillEmptyOnboardingFields(before, language);
            const ownership = { ...exampleOwnership.current };
            const generated = captureOnboardingExampleOwnership(filled);
            for (const key of localizedOnboardingExampleFields)
              if (JSON.stringify(before[key]) !== JSON.stringify(filled[key]))
                Object.assign(ownership, { [key]: generated[key] });
            update(filled, ownership);
            setValidation(false);
            setExampleApplied(true);
          }}
        >
          {t(
            "Fill empty fields with example",
            "Completar campos vacíos con el ejemplo",
          )}
        </button>
      </div>
      {exampleApplied ? (
        <p role="status" className="guided-onboarding__example-status">
          {t(
            "Empty fields filled with the example. Your existing entries were kept.",
            "Completamos los campos vacíos con el ejemplo. Conservamos tus datos anteriores.",
          )}
        </p>
      ) : null}
      {saveStatus === "error" || saveStatus === "conflict" ? (
        <div className="guided-onboarding__recovery">
          <button
            type="button"
            onClick={() => {
              if (saveStatus === "conflict" || !ready)
                void loadDraft(saveStatus === "conflict");
              else void persist();
            }}
          >
            {saveStatus === "conflict" || !ready
              ? t("Load saved setup", "Cargar configuración guardada")
              : t("Retry saving", "Reintentar guardado")}
          </button>
        </div>
      ) : null}
      <nav
        aria-label={t("Setup steps", "Pasos de configuración")}
        className="guided-onboarding__steps"
      >
        <ol>
          {onboardingSteps.map((step, index) => (
            <li key={step}>
              <button
                type="button"
                aria-current={step === draft.step ? "step" : undefined}
                disabled={disabled}
                onClick={() => go(step)}
              >
                <span aria-hidden="true">{index + 1}</span>
                {labels[step]}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <form onSubmit={(event) => void create(event)} noValidate>
        <div className="guided-onboarding__panel">
          <p className="guided-onboarding__step-count">
            {t(`Step ${stepIndex + 1} of 6`, `Paso ${stepIndex + 1} de 6`)}
          </p>
          <h2 ref={heading} tabIndex={-1}>
            {labels[draft.step]}
          </h2>
          {validation ? (
            <p role="alert" className="guided-onboarding__error">
              {t(
                "Complete the required fields below. Open questions can still be explored during discovery.",
                "Completa los campos obligatorios. Las preguntas pendientes se podrán explorar durante el descubrimiento.",
              )}
            </p>
          ) : null}
          <fieldset disabled={disabled}>
            <legend className="sr-only">{labels[draft.step]}</legend>
            {draft.step === "problem" ? (
              <>
                <p>
                  {t(
                    "Start with the problem people face, before deciding on a feature.",
                    "Empieza por el problema de las personas, antes de elegir una funcionalidad.",
                  )}
                </p>
                {field(
                  "name",
                  t(
                    "What is this initiative called?",
                    "¿Cómo se llama esta iniciativa?",
                  ),
                  {
                    required: true,
                    example: t(
                      "Simpler customer onboarding",
                      "Alta de clientes más sencilla",
                    ),
                  },
                )}
                <div className="guided-onboarding__grid">
                  {field(
                    "product",
                    t("Which product or service?", "¿Qué producto o servicio?"),
                    {
                      required: true,
                      example: t(
                        "Business account opening",
                        "Apertura de cuentas empresariales",
                      ),
                    },
                  )}
                  {field(
                    "businessDomain",
                    t("Which business area?", "¿Qué área de negocio?"),
                    {
                      required: true,
                      example: t("Digital banking", "Banca digital"),
                    },
                  )}
                </div>
                {field(
                  "businessProblem",
                  t(
                    "What problem needs to be solved?",
                    "¿Qué problema hay que resolver?",
                  ),
                  {
                    required: true,
                    max: 1000,
                    multiline: true,
                    example: t(
                      "Applicants repeat document uploads when switching channels. This delays approval.",
                      "Los solicitantes vuelven a subir documentos al cambiar de canal. Esto retrasa la aprobación.",
                    ),
                    hint: t(
                      "Describe what happens today, who is affected, and the observation or evidence behind it. Keep the proposed feature in the scope step.",
                      "Describe qué pasa hoy, a quién afecta y qué observación o evidencia lo respalda. Deja la funcionalidad propuesta para el paso de alcance.",
                    ),
                  },
                )}
              </>
            ) : null}
            {draft.step === "outcomes" ? (
              <>
                <p>
                  {t(
                    "Describe the change you want to see and who benefits.",
                    "Describe el cambio que buscas y quién se beneficia.",
                  )}
                </p>
                {field(
                  "outcomes",
                  t(
                    "What would success look like?",
                    "¿Cómo se vería el éxito?",
                  ),
                  {
                    required: true,
                    max: 1000,
                    multiline: true,
                    example: t(
                      "Fewer repeated uploads and faster completion. Confirm the baseline and target with the product owner.",
                      "Menos cargas repetidas y una finalización más rápida. Confirma la situación actual y la meta con el responsable de producto.",
                    ),
                  },
                )}
                <label
                  className="guided-onboarding__field"
                  htmlFor="onboarding-targetAudience"
                >
                  <span id="onboarding-targetAudience-label">
                    {t(
                      "Who will benefit? (required)",
                      "¿Quién se beneficiará? (obligatorio)",
                    )}
                  </span>
                  <textarea
                    id="onboarding-targetAudience"
                    name="targetAudience"
                    value={draft.targetAudience.join("\n")}
                    rows={3}
                    maxLength={2000}
                    aria-required="true"
                    aria-labelledby="onboarding-targetAudience-label"
                    aria-invalid={
                      (validation &&
                        !draft.targetAudience.some((item) => item.trim())) ||
                      draft.targetAudience.length > 100 ||
                      draft.targetAudience.some((item) => item.length > 200) ||
                      undefined
                    }
                    aria-describedby="onboarding-audience-hint"
                    onChange={(event) =>
                      update({ targetAudience: event.target.value.split("\n") })
                    }
                  />
                  <small id="onboarding-audience-hint">
                    {t(
                      "One group per line, up to 100 groups and 200 characters per group. For example: applicants; operations reviewers.",
                      "Un grupo por línea, hasta 100 grupos y 200 caracteres por grupo. Incluye usuarios, segmentos de clientes y equipos operativos afectados.",
                    )}
                  </small>
                  {draft.targetAudience.length > 100 ||
                  draft.targetAudience.some((item) => item.length > 200) ? (
                    <small className="guided-onboarding__error" role="alert">
                      {t(
                        "Use up to 100 groups with at most 200 characters each so this setup can be saved.",
                        "Usa hasta 100 grupos de hasta 200 caracteres cada uno para guardar esta configuración.",
                      )}
                    </small>
                  ) : null}
                </label>
              </>
            ) : null}
            {draft.step === "scope" ? (
              <>
                <p>
                  {t(
                    "Keep the first release focused. Uncertain boundaries become discovery questions.",
                    "Mantén acotada la primera entrega. Los límites inciertos se aclararán durante el descubrimiento.",
                  )}
                </p>
                {field(
                  "inScope",
                  t(
                    "What is included in this release?",
                    "¿Qué incluye esta entrega?",
                  ),
                  {
                    required: true,
                    max: 1500,
                    multiline: true,
                    example: t(
                      "Mobile and web onboarding, document validation, and exception handoff.",
                      "Alta en móvil y web, validación de documentos y derivación de excepciones.",
                    ),
                    hint: t(
                      "Describe the proposed functionality, channels, known product rules, exceptions and dependencies. Identify whose decision or source supports each rule. Mark anything uncertain as pending.",
                      "Describe la funcionalidad propuesta, canales, reglas conocidas, excepciones y dependencias. Indica qué decisión o fuente respalda cada regla. Marca como pendiente lo que no sepas.",
                    ),
                  },
                )}
                {field(
                  "outOfScope",
                  t(
                    "What is excluded or still undecided?",
                    "¿Qué queda fuera o está por decidir?",
                  ),
                  {
                    max: 1500,
                    multiline: true,
                    example: t(
                      "Branch-assisted onboarding is a later decision owned by the product owner.",
                      "El alta asistida en sucursal queda para una decisión posterior del responsable de producto.",
                    ),
                  },
                )}
                <div className="guided-onboarding__grid">
                  {field(
                    "targetRelease",
                    t(
                      "When is the target release?",
                      "¿Cuándo se prevé la entrega?",
                    ),
                    {
                      max: 100,
                      example: t(
                        "Q1 2027, or leave open",
                        "Primer trimestre de 2027, o déjalo pendiente",
                      ),
                    },
                  )}
                  <label
                    className="guided-onboarding__field"
                    htmlFor="onboarding-riskClassification"
                  >
                    <span id="onboarding-riskClassification-label">
                      {t("Business risk", "Riesgo de negocio")}
                    </span>
                    <select
                      id="onboarding-riskClassification"
                      aria-labelledby="onboarding-riskClassification-label"
                      name="riskClassification"
                      value={draft.riskClassification}
                      onChange={(event) =>
                        update({
                          riskClassification: event.target
                            .value as OnboardingDraft["riskClassification"],
                        })
                      }
                    >
                      {(["Low", "Moderate", "High", "Critical"] as const).map(
                        (risk) => (
                          <option key={risk} value={risk}>
                            {
                              {
                                Low: t("Low", "Bajo"),
                                Moderate: t("Moderate", "Moderado"),
                                High: t("High", "Alto"),
                                Critical: t("Critical", "Crítico"),
                              }[risk]
                            }
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <details>
                  <summary>
                    {t(
                      "Document language and systems context",
                      "Idioma del documento y contexto de sistemas",
                    )}
                  </summary>
                  <p>
                    {t(
                      "Choose the language for new document content independently of the interface. Source excerpts and saved versions retain their wording.",
                      "Elige el idioma del contenido documental nuevo de forma independiente de la interfaz. Los extractos de fuentes y las versiones guardadas conservan su texto.",
                    )}
                  </p>
                  <div className="guided-onboarding__grid">
                    <label
                      className="guided-onboarding__field"
                      htmlFor="onboarding-outputLanguage"
                    >
                      <span id="onboarding-outputLanguage-label">
                        {t(
                          `${artifactLabel} output language`,
                          `Idioma de salida del ${artifactLabel}`,
                        )}
                      </span>
                      <select
                        name="outputLanguage"
                        id="onboarding-outputLanguage"
                        aria-labelledby="onboarding-outputLanguage-label"
                        value={draft.outputLanguage}
                        onChange={(event) =>
                          update({
                            outputLanguage: event.target
                              .value as OnboardingDraft["outputLanguage"],
                          })
                        }
                        aria-describedby="onboarding-language-help"
                      >
                        <option value="English">
                          {t("English", "Inglés")}
                        </option>
                        <option value="Spanish">
                          {t("Spanish", "Español")}
                        </option>
                      </select>
                      <small id="onboarding-language-help">
                        {t(
                          "Changing EN/ES in the header changes only the interface; this preference is saved with the project.",
                          "Cambiar EN/ES en la cabecera solo cambia la interfaz; esta preferencia se guarda con el proyecto.",
                        )}
                      </small>
                    </label>
                    <label
                      className="guided-onboarding__field"
                      htmlFor="onboarding-technologyProfileId"
                    >
                      <span id="onboarding-technologyProfileId-label">
                        {t("Systems context", "Contexto de sistemas")}
                      </span>
                      <select
                        name="technologyProfileId"
                        id="onboarding-technologyProfileId"
                        aria-labelledby="onboarding-technologyProfileId-label"
                        value={draft.technologyProfileId}
                        onChange={(event) =>
                          update({
                            technologyProfileId: event.target
                              .value as OnboardingDraft["technologyProfileId"],
                          })
                        }
                      >
                        <option value="generic-banking-web-application-v1">
                          {t(
                            "Digital banking, web and mobile",
                            "Banca digital, web y móvil",
                          )}
                        </option>
                        <option value="generic-api-and-microservice-v1">
                          {t("APIs and services", "API y servicios")}
                        </option>
                      </select>
                    </label>
                  </div>
                </details>
              </>
            ) : null}
            {draft.step === "stakeholders" ? (
              <>
                <p>
                  {t(
                    "Name the accountable owners and the people whose decisions are needed. Adding someone does not mark their input as received.",
                    "Indica los responsables y las personas cuyas decisiones se necesitan. Añadir a alguien no registra su aporte como recibido ni demuestra que revisó la solicitud.",
                  )}
                </p>
                <div className="guided-onboarding__grid">
                  {field(
                    "businessOwner",
                    t(
                      "Who owns the business outcome?",
                      "¿Quién responde por el resultado de negocio?",
                    ),
                    {
                      required: true,
                      example: t(
                        "Name or accountable team",
                        "Nombre o equipo responsable",
                      ),
                    },
                  )}
                  {field(
                    "productOwner",
                    t(
                      "Who decides product priorities?",
                      "¿Quién decide las prioridades del producto?",
                    ),
                    {
                      required: true,
                      example: t(
                        "Name or accountable team",
                        "Nombre o equipo responsable",
                      ),
                    },
                  )}
                </div>
                <h3>{t("Other contributors", "Otros colaboradores")}</h3>
                <p>
                  {t(
                    "After setup, open a contributor to ask questions tailored to their role and record their decisions.",
                    "Después de la configuración, abre un colaborador para hacer preguntas según su rol y registrar sus decisiones.",
                  )}
                </p>
                {draft.stakeholders.map((stakeholder, index) => (
                  <div key={index} className="guided-onboarding__contributor">
                    <label
                      className="guided-onboarding__field"
                      htmlFor={`onboarding-contributor-${index}-name`}
                    >
                      <span id={`onboarding-contributor-${index}-name-label`}>
                        {t(
                          `Contributor ${index + 1} name`,
                          `Nombre del colaborador ${index + 1}`,
                        )}
                      </span>
                      <input
                        value={stakeholder.name}
                        id={`onboarding-contributor-${index}-name`}
                        aria-labelledby={`onboarding-contributor-${index}-name-label`}
                        maxLength={200}
                        onChange={(event) =>
                          update({
                            stakeholders: draft.stakeholders.map(
                              (item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, name: event.target.value }
                                  : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label
                      className="guided-onboarding__field"
                      htmlFor={`onboarding-contributor-${index}-role`}
                    >
                      <span id={`onboarding-contributor-${index}-role-label`}>
                        {t(
                          `Contributor ${index + 1} role`,
                          `Rol del colaborador ${index + 1}`,
                        )}
                      </span>
                      <select
                        value={stakeholder.role}
                        id={`onboarding-contributor-${index}-role`}
                        aria-labelledby={`onboarding-contributor-${index}-role-label`}
                        onChange={(event) =>
                          update({
                            stakeholders: draft.stakeholders.map(
                              (item, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...item,
                                      role: event.target
                                        .value as typeof stakeholder.role,
                                    }
                                  : item,
                            ),
                          })
                        }
                      >
                        {Object.entries(roleLabels).map(([role, label]) => (
                          <option key={role} value={role}>
                            {label[language === "es" ? 1 : 0]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          stakeholders: draft.stakeholders.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                      aria-label={t(
                        `Remove contributor ${index + 1}`,
                        `Quitar colaborador ${index + 1}`,
                      )}
                    >
                      {t("Remove", "Quitar")}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={draft.stakeholders.length >= 20}
                  onClick={() =>
                    update({
                      stakeholders: [
                        ...draft.stakeholders,
                        { name: "", role: "Business Analyst" },
                      ],
                    })
                  }
                >
                  {t("Add a contributor", "Añadir un colaborador")}
                </button>
              </>
            ) : null}
            {draft.step === "sources" ? (
              <>
                <p>
                  {t(
                    "Plan the evidence you will use. You will add the actual files, excerpts, and SME input in Sources & Traceability after setup.",
                    "Planifica la evidencia que usarás. Añadirás los archivos, extractos y aportes de expertos en Fuentes y trazabilidad después de la configuración.",
                  )}
                </p>
                {field(
                  "sourcePlan",
                  t(
                    "Which materials or people can support this brief?",
                    "¿Qué materiales o personas respaldan este contexto?",
                  ),
                  {
                    max: 500,
                    multiline: true,
                    example: t(
                      "Business request, current product rules and any existing Analysis Document. Identify the version and responsible owner.",
                      "Solicitud de negocio, reglas actuales del producto y Documento de Análisis existente. Identifica la versión y a su responsable.",
                    ),
                  },
                )}
                <p className="guided-onboarding__callout">
                  {t(
                    "This plan is context, not source evidence. Discovery will check the uploaded sources and ask about missing or conflicting information.",
                    "Este plan aporta contexto, pero no es evidencia documental. El descubrimiento contrastará las fuentes cargadas y preguntará por la información faltante o contradictoria.",
                  )}
                </p>
              </>
            ) : null}
            {draft.step === "quality" ? (
              <>
                <p>
                  {t(
                    "Use the standard guide as a starting point. Add any domain-specific review expectations.",
                    "Usa la guía estándar como punto de partida. Añade las expectativas de revisión específicas de tu dominio.",
                  )}
                </p>
                {field(
                  "qualityGuide",
                  t(
                    "Quality Guide or review expectations",
                    "Guía de calidad o expectativas de revisión",
                  ),
                  {
                    max: 700,
                    multiline: true,
                    example: t(
                      "Clear scope, testable requirements, reliable sources, and named owners for decisions.",
                      "Alcance claro, requisitos verificables, fuentes fiables y responsables de las decisiones.",
                    ),
                  },
                )}
                <div className="guided-onboarding__grid">
                  {field(
                    "qualityReviewer",
                    t(
                      "Who coordinates the quality review?",
                      "¿Quién coordina la revisión de calidad?",
                    ),
                    {
                      required: true,
                      example: t(
                        "Named reviewer or accountable role",
                        "Revisor identificado o rol responsable",
                      ),
                    },
                  )}
                  <label
                    className="guided-onboarding__field"
                    htmlFor="onboarding-qualityThreshold"
                  >
                    <span id="onboarding-qualityThreshold-label">
                      {t(
                        "Minimum quality score for sign-off",
                        "Puntuación mínima de calidad para la aprobación",
                      )}
                    </span>
                    <input
                      type="number"
                      name="qualityThreshold"
                      id="onboarding-qualityThreshold"
                      aria-labelledby="onboarding-qualityThreshold-label"
                      aria-describedby="onboarding-qualityThreshold-hint"
                      min={1}
                      max={100}
                      value={draft.qualityThreshold}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (
                          Number.isInteger(value) &&
                          value >= 1 &&
                          value <= 100
                        )
                          update({ qualityThreshold: value });
                      }}
                    />
                    <small id="onboarding-qualityThreshold-hint">
                      {t(
                        `The ${artifactLabel} must meet this score before sign-off. Blocking findings and explicit human approval still apply.`,
                        `El ${artifactLabel} debe alcanzar esta puntuación antes de la aprobación. Siguen vigentes los hallazgos bloqueantes y la aprobación humana explícita.`,
                      )}
                    </small>
                  </label>
                </div>
                <div className="guided-onboarding__callout">
                  <strong>
                    {t(
                      "Next: add evidence and explore the gaps",
                      "Siguiente: añade evidencia y aclara las dudas",
                    )}
                  </strong>
                  <p>
                    {t(
                      `Setup creates an intake, not a generated or approved ${artifactLabel}. The intake agent and contributors will help challenge the problem, boundaries, and decisions before drafting.`,
                      `La configuración crea una solicitud, no un ${artifactLabel} generado ni aprobado. El agente y los participantes ayudarán a cuestionar el problema, los límites y las decisiones antes de redactar.`,
                    )}
                  </p>
                </div>
              </>
            ) : null}
            {unknownTopics.some((topic) => topic.step === draft.step) ? (
              <details className="guided-onboarding__unknowns">
                <summary>
                  {t(
                    "Something is still unknown?",
                    "¿Hay algo que aún no sabes?",
                  )}
                </summary>
                <p>
                  {t(
                    "Record it as pending in the same context field. This preserves the question for discovery; it does not confirm a fact or resolve a blocker.",
                    "Regístralo como pendiente en el mismo campo de contexto. Así se conserva para el descubrimiento; no confirma un hecho ni resuelve un bloqueo.",
                  )}
                </p>
                <div className="guided-onboarding__pending-buttons">
                  {unknownTopics
                    .filter((topic) => topic.step === draft.step)
                    .map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        disabled={topic.recorded}
                        onClick={() => recordUnknown(topic.id)}
                      >
                        {topic.recorded
                          ? t(
                              `Pending recorded: ${topic.label}`,
                              `Pendiente registrado: ${topic.label}`,
                            )
                          : t(
                              `Mark pending: ${topic.label}`,
                              `Marcar pendiente: ${topic.label}`,
                            )}
                      </button>
                    ))}
                </div>
                {pendingNoteError ? (
                  <p role="alert" className="guided-onboarding__error">
                    {t(
                      "The context field has reached its length limit. Shorten it before adding this pending note; your text has not changed.",
                      "El campo de contexto alcanzó su límite. Acorta el texto antes de agregar este pendiente; tu texto no cambió.",
                    )}
                  </p>
                ) : null}
              </details>
            ) : null}
            {visibleUnknowns.length > 0 ? (
              <section
                className="guided-onboarding__pending"
                aria-labelledby="onboarding-pending-title"
              >
                <h3 id="onboarding-pending-title">
                  {t("Pending context", "Contexto pendiente")}
                </h3>
                <p>
                  {t(
                    "These notes stay in the brief. After setup, use Discovery and the existing participant questions to record responses. Names below identify recorded owners, not confirmed participation.",
                    "Estas notas se conservan en la solicitud. Después, usa Descubrimiento y las preguntas de participantes para registrar respuestas. Los nombres identifican responsables registrados, no participación confirmada.",
                  )}
                </p>
                <ul>
                  {visibleUnknowns.map((topic) => (
                    <li key={topic.id}>
                      <div>
                        <strong>{topic.label}</strong>
                        <p>{topic.impact}</p>
                        <small>
                          {topic.ownerRole}:{" "}
                          {topic.ownerName ||
                            t("Not identified", "Sin identificar")}
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => goToTopic(topic.step, topic.field)}
                      >
                        {t(
                          `Review ${topic.label.toLowerCase()}`,
                          `Revisar ${topic.label.toLowerCase()}`,
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </fieldset>
        </div>
        <footer className="guided-onboarding__actions">
          <button
            type="button"
            onClick={() => go(onboardingSteps[stepIndex - 1] ?? "problem")}
            disabled={disabled || stepIndex === 0}
          >
            {t("Back", "Atrás")}
          </button>
          <span>
            {t(
              "Your entries stay with this setup.",
              "Tus datos se conservan en esta configuración.",
            )}
          </span>
          {draft.step === "quality" ? (
            <button
              key="create-brief"
              className="guided-onboarding__primary"
              type="submit"
              disabled={disabled}
              data-testid="save-project-setup"
            >
              {creating
                ? t("Creating…", "Creando…")
                : t(
                    "Create brief & add sources",
                    "Crear contexto y añadir fuentes",
                  )}
            </button>
          ) : (
            <button
              key="continue-setup"
              className="guided-onboarding__primary"
              type="button"
              onClick={(event) => {
                // A completed example must never submit when this step changes
                // the footer from Continue into the final submit button.
                event.preventDefault();
                void nextStep();
              }}
              disabled={disabled}
            >
              {t("Continue", "Continuar")}
            </button>
          )}
        </footer>
      </form>
    </section>
  );
}

export default GuidedOnboarding;
