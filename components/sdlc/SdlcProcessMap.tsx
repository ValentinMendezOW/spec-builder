"use client";

import { useId, useRef, useState } from "react";
import {
  initialProcessStage,
  processReferences,
  processStages,
  processSupport,
  type ProcessLocale,
  type ProcessProduct,
} from "@/components/sdlc/process-content";
import "./sdlc-process.css";

export interface SdlcProcessMapProps {
  product: ProcessProduct;
  locale: ProcessLocale;
  onNavigate: (target: string) => void;
  documentLabel?: string;
}

export function SdlcProcessMap({
  product,
  locale,
  onNavigate,
  documentLabel = "BRD",
}: SdlcProcessMapProps) {
  const [focusProduct, setFocusProduct] = useState(product);
  const [stageId, setStageId] = useState(() => initialProcessStage(product));
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const detail = useRef<HTMLElement | null>(null);
  const id = useId();
  const t = (en: string, es: string) => (locale === "es" ? es : en);
  const selectedIndex = Math.max(
    0,
    processStages.findIndex((stage) => stage.id === stageId),
  );
  const selected = processStages[selectedIndex]!;
  const supportLabel = (support: ReturnType<typeof processSupport>) =>
    support === "primary"
      ? t("Primary focus", "Foco principal")
      : support === "support"
        ? t("PoC support", "Apoyo de la PoC")
        : t("Process context", "Contexto del proceso");
  function focusOn(nextProduct: ProcessProduct) {
    setFocusProduct(nextProduct);
    setStageId(initialProcessStage(nextProduct));
  }
  const actions =
    product === "spec-builder"
      ? [
          { target: "setup", label: t("Define the idea", "Define la idea") },
          {
            target: "discovery",
            label: t("Review open questions", "Revisa preguntas pendientes"),
          },
          {
            target: "draft",
            label: t(`Open ${documentLabel}`, `Abre el ${documentLabel}`),
          },
          {
            target: "exports",
            label: t(
              "Open document exports",
              "Abre las exportaciones documentales",
            ),
          },
        ]
      : [
          {
            target: "sources",
            label: t("Review input sources", "Revisa las fuentes de entrada"),
          },
          {
            target: "coverage",
            label: t("Review coverage", "Revisa la cobertura"),
          },
          {
            target: "matrix",
            label: t("Open traceability", "Abre la trazabilidad"),
          },
          {
            target: "exports",
            label: t(
              "Open EPP and plan exports",
              "Abre las exportaciones de EPP y plan",
            ),
          },
        ];

  return (
    <section
      className="sdlc-map"
      data-testid="sdlc-process-map"
      aria-labelledby={`${id}-title`}
    >
      <header className="sdlc-map__header">
        <span className="sdlc-map__eyebrow">
          {t(
            "BBVA Mexico / Process context",
            "BBVA México / Contexto del proceso",
          )}
        </span>
        <h1 id={`${id}-title`}>
          {t(
            "Where the PoCs fit in the SDLC",
            "Dónde encajan las PoC en el SDLC",
          )}
        </h1>
        <p>
          {t(
            "Explore the seven stages, their participants and the handoff between requirements and testing. This map explains the process; it does not measure project progress.",
            "Explora las siete etapas, sus participantes y el traspaso entre requerimientos y pruebas. Este mapa explica el proceso; no mide el avance del proyecto.",
          )}
        </p>
      </header>

      <div
        className="sdlc-map__products"
        role="group"
        aria-label={t(
          "Highlight a PoC's contribution",
          "Resalta la aportación de una PoC",
        )}
      >
        {(["spec-builder", "test-plan-generator"] as const).map((value) => (
          <button
            key={value}
            type="button"
            className="sdlc-map__product"
            aria-pressed={focusProduct === value}
            onClick={() => focusOn(value)}
          >
            <span className="sdlc-map__product-top">
              <strong>
                {value === "spec-builder"
                  ? "Spec Builder"
                  : "Test Plan Generator"}
              </strong>
              {product === value && (
                <span className="sdlc-map__tag">
                  {t("This app", "Esta aplicación")}
                </span>
              )}
            </span>
            <span>
              {value === "spec-builder"
                ? t(
                    "01–02 / Define the idea and consolidate functional requirements.",
                    "01–02 / Concreta la idea y consolida los requerimientos funcionales.",
                  )
                : t(
                    "03–05 / Plan and design tests, with traceability for execution preparation.",
                    "03–05 / Planifica y diseña pruebas, con trazabilidad para preparar la ejecución.",
                  )}
            </span>
          </button>
        ))}
      </div>

      <div className="sdlc-map__flow">
        <div className="sdlc-map__phase-labels" aria-hidden="true">
          <span>{t("Ideation", "Ideación")}</span>
          <span>{t("Execution", "Ejecución")}</span>
        </div>
        <div
          className="sdlc-map__stages"
          role="tablist"
          aria-label={t("SDLC stages", "Etapas del SDLC")}
        >
          {processStages.map((stage, index) => {
            const support = processSupport(focusProduct, stage.id);
            return (
              <button
                key={stage.id}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${stage.id}`}
                aria-controls={`${id}-detail`}
                aria-selected={selected.id === stage.id}
                tabIndex={selected.id === stage.id ? 0 : -1}
                data-testid={`sdlc-stage-${stage.id}`}
                className={`sdlc-map__stage sdlc-map__stage--${support}`}
                onClick={() => setStageId(stage.id)}
                onKeyDown={(event) => {
                  const nextIndex =
                    event.key === "ArrowRight"
                      ? (index + 1) % processStages.length
                      : event.key === "ArrowLeft"
                        ? (index + processStages.length - 1) %
                          processStages.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? processStages.length - 1
                            : -1;
                  if (nextIndex < 0) return;
                  event.preventDefault();
                  setStageId(processStages[nextIndex]!.id);
                  tabs.current[nextIndex]?.focus();
                }}
              >
                <span className="sdlc-map__number">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <strong>{stage.title[locale]}</strong>
                <span className="sdlc-map__support">
                  {supportLabel(support)}
                </span>
              </button>
            );
          })}
        </div>
        <p className="sdlc-map__flow-note">
          {t(
            "Select a stage to explore it. Scope changes and questions can send work back to an earlier stage.",
            "Selecciona una etapa para explorarla. Los cambios de alcance y las preguntas pueden devolver el trabajo a una etapa anterior.",
          )}
        </p>
      </div>

      <section
        ref={detail}
        id={`${id}-detail`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${selected.id}`}
        tabIndex={0}
        className="sdlc-map__detail"
        data-testid="sdlc-stage-detail"
      >
        <header className="sdlc-map__detail-header">
          <div>
            <span className="sdlc-map__eyebrow">
              {t("Selected stage", "Etapa seleccionada")} /{" "}
              {String(selectedIndex + 1).padStart(2, "0")}
            </span>
            <h2>{selected.title[locale]}</h2>
            <p>{selected.purpose[locale]}</p>
          </div>
          <div className="sdlc-map__pager">
            <button
              type="button"
              disabled={selectedIndex === 0}
              onClick={() => setStageId(processStages[selectedIndex - 1]!.id)}
              aria-label={t("Previous stage", "Etapa anterior")}
              title={
                selectedIndex === 0
                  ? t("First stage", "Primera etapa")
                  : t("Previous stage", "Etapa anterior")
              }
            >
              ←
            </button>
            <button
              type="button"
              disabled={selectedIndex === processStages.length - 1}
              onClick={() => setStageId(processStages[selectedIndex + 1]!.id)}
              aria-label={t("Next stage", "Etapa siguiente")}
              title={
                selectedIndex === processStages.length - 1
                  ? t("Last stage", "Última etapa")
                  : t("Next stage", "Etapa siguiente")
              }
            >
              →
            </button>
          </div>
        </header>
        <div className="sdlc-map__detail-grid">
          <div className="sdlc-map__work">
            <div className="sdlc-map__artifacts">
              <div>
                <h3>{t("Inputs", "Entradas")}</h3>
                <ul>
                  {selected.inputs.map((item) => (
                    <li key={item.en}>{item[locale]}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>{t("Deliverables", "Entregables")}</h3>
                <ul>
                  {selected.outputs.map((item) => (
                    <li key={item.en}>{item[locale]}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="sdlc-map__contribution">
              <h3>
                Spec Builder{" "}
                <span className="sdlc-map__tag">
                  {supportLabel(processSupport("spec-builder", selected.id))}
                </span>
              </h3>
              <p>{selected.spec[locale]}</p>
            </div>
            <div className="sdlc-map__contribution">
              <h3>
                Test Plan Generator{" "}
                <span className="sdlc-map__tag">
                  {supportLabel(
                    processSupport("test-plan-generator", selected.id),
                  )}
                </span>
              </h3>
              <p>{selected.testPlan[locale]}</p>
            </div>
            <aside className="sdlc-map__decision">
              <h3>
                {t("Human decision / control", "Decisión / control humano")}
              </h3>
              <p>{selected.humanDecision[locale]}</p>
            </aside>
          </div>
          <aside className="sdlc-map__people">
            <h3>{t("Who contributes", "Quién participa")}</h3>
            <dl>
              {selected.people.map((person) => (
                <div key={person.role}>
                  <dt>{person.role}</dt>
                  <dd>{person.contribution[locale]}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary>
                {t("Other teams in the process", "Otros equipos del proceso")}
              </summary>
              <p>{selected.otherTeams[locale]}</p>
            </details>
            <p className="sdlc-map__small">
              {t(
                "Roles describe contributions; they do not assign people or imply attendance, authentication or approval.",
                "Los roles describen aportaciones; no asignan personas ni implican asistencia, autenticación o aprobación.",
              )}
            </p>
          </aside>
        </div>
        <details className="sdlc-map__references">
          <summary>
            {t("Basis for this stage", "Fuentes de esta etapa")} (
            {selected.sources.length})
          </summary>
          <ul>
            {processReferences
              .filter((reference) => selected.sources.includes(reference.id))
              .map((reference) => (
                <li key={reference.id}>
                  <strong>{reference.title}</strong>
                  <span>{reference.locator[locale]}</span>
                </li>
              ))}
          </ul>
          <p>
            {t(
              "Summary of the supplied October–November 2026 materials, not a certification of current bank policy. Private source files remain outside the application.",
              "Síntesis de los materiales compartidos de octubre–noviembre de 2026; no certifica la normativa vigente del banco. Los archivos privados permanecen fuera de la aplicación.",
            )}
          </p>
        </details>
      </section>

      <section className="sdlc-map__handoff" aria-labelledby={`${id}-handoff`}>
        <h2 id={`${id}-handoff`}>
          {t("How the two PoCs connect", "Cómo se conectan las dos PoC")}
        </h2>
        <div className="sdlc-map__handoff-grid">
          <article>
            <span className="sdlc-map__eyebrow">Spec Builder</span>
            <h3>{t("Functional baseline", "Base funcional")}</h3>
            <p>
              {t(
                `Reviewed ${documentLabel}, Analysis Document, requirements, sources and recorded decisions.`,
                `${documentLabel} revisado, Documento de Análisis, requisitos, fuentes y decisiones registradas.`,
              )}
            </p>
          </article>
          <article className="sdlc-map__transfer">
            <span className="sdlc-map__tag">
              {t("Manual handoff today", "Traspaso manual hoy")}
            </span>
            <h3>
              {t(
                "Approved version → input source",
                "Versión aprobada → fuente de entrada",
              )}
            </h3>
            <p>
              {t(
                "Export after human approval; upload the approved requirements to Test Plan Generator with the Xray export and QA standards. There is no automatic synchronization between the apps.",
                "Exporta tras la aprobación humana; carga los requisitos aprobados en Test Plan Generator junto con la exportación de Xray y los estándares de QA. No hay sincronización automática entre las aplicaciones.",
              )}
            </p>
          </article>
          <article>
            <span className="sdlc-map__eyebrow">Test Plan Generator</span>
            <h3>{t("Reviewable test plan", "Plan de pruebas revisable")}</h3>
            <p>
              {t(
                "Coverage decisions, proposed tests, traceability, EPP and plan exports. QA approval applies to the exact exported plan version.",
                "Decisiones de cobertura, pruebas propuestas, trazabilidad, EPP y exportaciones del plan. La aprobación de QA aplica a la versión exacta del plan exportado.",
              )}
            </p>
          </article>
        </div>
        <p className="sdlc-map__feedback">
          ↶{" "}
          {t(
            "A test review reveals a new business rule? Return it to the Product Owner and the requirements version; do not present a QA assumption as an approved source rule.",
            "¿La revisión de pruebas revela una regla de negocio nueva? Devuélvela al Product Owner y a la versión de requisitos; no presentes un supuesto de QA como una regla de fuente aprobada.",
          )}
        </p>
        <details className="sdlc-map__context">
          <summary>
            {t(
              "EPP, C204 and Xray are different artifacts",
              "EPP, C204 y Xray son elementos distintos",
            )}
          </summary>
          <p>
            {t(
              "EPP defines strategy and planning, begins in design and is updated through later stages. The supplied interviews describe C204 as the document predecessor for cases and evidence, and a transition to Xray for tests, plans and executions. The PoC exports planning content and test designs; it does not create execution evidence or write to Xray.",
              "El EPP define estrategia y planificación, nace en diseño y se actualiza en etapas posteriores. Las entrevistas describen C204 como el antecedente documental de casos y evidencias, y una transición a Xray para pruebas, planes y ejecuciones. La PoC exporta planificación y diseños de pruebas; no crea evidencias de ejecución ni escribe en Xray.",
            )}
          </p>
        </details>
      </section>

      <section
        className="sdlc-map__collaboration"
        aria-labelledby={`${id}-collaboration`}
      >
        <div>
          <h2 id={`${id}-collaboration`}>
            {t(
              "The sala de diseño connection",
              "La conexión con la sala de diseño",
            )}
          </h2>
          <p>
            {t(
              "The interviews describe an evolving workspace spanning ideation, requirements and design: bring participants, documents and open decisions together. In these PoCs, this is reflected in registered contributions, evidence, questions and review history. Real-time co-editing and a shared agent platform are not implemented.",
              "Las entrevistas describen un espacio en evolución entre ideación, requerimientos y diseño: reunir participantes, documentos y decisiones pendientes. En estas PoC se refleja en aportaciones registradas, evidencias, preguntas e historial de revisión. La coedición en tiempo real y una plataforma compartida de agentes no están implementadas.",
            )}
          </p>
          <p className="sdlc-map__small">
            {t(
              "Source: AI Projects v2 interview, 22 October 2026, paragraphs 1622–1644 in the consolidated transcripts.",
              "Fuente: entrevista AI Projects v2, 22 de octubre de 2026, párrafos 1622–1644 de las transcripciones consolidadas.",
            )}
          </p>
        </div>
        <button
          type="button"
          data-testid="sdlc-explore-handoff"
          onClick={() => {
            setStageId("analysis");
            requestAnimationFrame(() => {
              detail.current?.focus({ preventScroll: true });
              detail.current?.scrollIntoView({
                behavior: "auto",
                block: "start",
              });
            });
          }}
        >
          {t(
            "Explore the decision handoff",
            "Explora el traspaso de decisiones",
          )}{" "}
          →
        </button>
      </section>

      <nav
        className="sdlc-map__actions"
        aria-label={t(
          "Continue in this application",
          "Continúa en esta aplicación",
        )}
      >
        <h2>
          {t("Continue in", "Continúa en")}{" "}
          {product === "spec-builder" ? "Spec Builder" : "Test Plan Generator"}
        </h2>
        <div>
          {actions.map((action) => (
            <button
              key={action.target}
              type="button"
              data-testid={`sdlc-action-${action.target}`}
              onClick={() => onNavigate(action.target)}
            >
              {action.label} →
            </button>
          ))}
        </div>
        <p>
          {t(
            "These links open existing views. They do not generate content, record decisions or approve anything.",
            "Estos enlaces abren las vistas existentes. No generan contenido, registran decisiones ni aprueban nada.",
          )}
        </p>
      </nav>
    </section>
  );
}
