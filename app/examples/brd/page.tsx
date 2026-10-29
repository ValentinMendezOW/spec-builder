import { createDemoProject } from "@/fixtures/demo-project";
import { createSpanishDemoBrd } from "@/fixtures/demo-brd-spanish";
import { ExampleBrdNavigation } from "@/components/ExampleBrdNavigation";
import { interfaceText } from "@/lib/ux/interface-copy";
import type { Requirement } from "@/lib/schemas";
import type { UiLanguage } from "@/lib/ux/language";

function RequirementExample({
  requirement,
  language,
}: {
  requirement: Requirement;
  language: UiLanguage;
}) {
  const t = (en: string, es: string) => (language === "es" ? es : en);
  return (
    <article className="brd-example-requirement">
      <h3>
        <code>{requirement.requirementId}</code> / {requirement.title}
      </h3>
      <p>
        {interfaceText(language, requirement.status)} /{" "}
        {interfaceText(language, requirement.priority)} /{" "}
        {interfaceText(language, requirement.category)}
      </p>
      <p>{requirement.requirementStatement}</p>
      <p>
        <strong>{t("Rationale", "Justificación")}:</strong>{" "}
        {requirement.rationale}
      </p>
      <h4>{t("Acceptance criteria", "Criterios de aceptación")}</h4>
      <ul>
        {requirement.acceptanceCriteria.map((criterion) => (
          <li key={criterion.criterionId}>{criterion.statement}</li>
        ))}
      </ul>
      <details>
        <summary>{t("Source evidence", "Evidencia de las fuentes")}</summary>
        {requirement.sourceReferences.map((source, index) => (
          <blockquote key={`${source.documentId}-${source.chunkId}-${index}`}>
            <p>{source.shortEvidenceSnippet}</p>
            <cite>
              {source.documentId} / {source.chunkId}
            </cite>
          </blockquote>
        ))}
      </details>
    </article>
  );
}

/** A prepared, read-only example. It never reads or changes a project or its approvals. */
export default async function ExampleBrdPage({
  searchParams,
}: {
  searchParams: Promise<{ language?: string; project?: string }>;
}) {
  const query = await searchParams;
  const language = query.language === "es" ? "es" : "en";
  const document =
    language === "es" ? createSpanishDemoBrd() : createDemoProject().prd!;
  const t = (en: string, es: string) => (language === "es" ? es : en);
  const projectId =
    typeof query.project === "string" && query.project.length <= 200
      ? query.project
      : undefined;
  const linked = new Set(
    document.sections.flatMap((section) => section.requirementIds),
  );
  const additional = document.requirements.filter(
    (requirement) => !linked.has(requirement.requirementId),
  );
  return (
    <>
      <ExampleBrdNavigation language={language} projectId={projectId} />
      <main className="brd-example" data-testid="brd-example" lang={language}>
        <header className="brd-example-title">
          <p className="eyebrow">
            {t("Example BRD / Read only", "BRD de ejemplo / Solo lectura")}
          </p>
          <h1>{document.title}</h1>
          <p>
            {t(
              "A complete example to show the result from the start. Your project is unchanged.",
              "Un ejemplo completo para mostrar el resultado desde el inicio. Tu proyecto se conserva sin cambios.",
            )}
          </p>
          <span className="status-chip">
            {t(
              "Draft / Human review required",
              "Borrador / Requiere revisión humana",
            )}
          </span>
        </header>
        <nav
          className="brd-example-index"
          aria-label={t("Document sections", "Secciones del documento")}
        >
          {document.sections.map((section) => (
            <a key={section.sectionId} href={`#section-${section.sectionId}`}>
              {section.title}
            </a>
          ))}
        </nav>
        {document.sections.map((section) => (
          <section
            className="brd-example-section"
            id={`section-${section.sectionId}`}
            key={section.sectionId}
          >
            <h2>{section.title}</h2>
            <p className="brd-example-prose">{section.content}</p>
            {section.requirementIds.map((id) => {
              const requirement = document.requirements.find(
                (entry) => entry.requirementId === id,
              );
              if (!requirement) return null;
              return (
                <RequirementExample
                  key={id}
                  requirement={requirement}
                  language={language}
                />
              );
            })}
          </section>
        ))}
        {additional.length > 0 ? (
          <section className="brd-example-title">
            <h2>
              {t("Additional requirements", "Requisitos complementarios")}
            </h2>
            {additional.map((requirement) => (
              <RequirementExample
                key={requirement.requirementId}
                requirement={requirement}
                language={language}
              />
            ))}
          </section>
        ) : null}
      </main>
    </>
  );
}
