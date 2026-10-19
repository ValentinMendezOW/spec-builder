import { describe, expect, it } from "vitest";
import { createDemoProject } from "@/fixtures/demo-project";
import { hasObservableAcceptanceCriterion } from "@/lib/validation/acceptance-criteria";
import { calculateQualityReport } from "@/lib/validation/quality-metrics";
import { projectWorkspace } from "@/lib/ux/workspace";

const statementOnly = (statement: string) => ({
  statement,
  given: null,
  when: null,
});

describe("shared observable acceptance criteria", () => {
  it.each([
    "El sistema debe devolver el identificador del expediente existente al consultar una solicitud.",
    "La aplicación deberá registrar el cambio de estado con la identidad y la fecha del solicitante.",
    "Los servicios deberán registrar una respuesta verificable para cada solicitud del usuario.",
    "Al completar la operación, entonces el resultado queda disponible en el historial de la solicitud.",
    "Verificar que el estado confirmado se conserve al volver a abrir la solicitud del cliente.",
    "La consulta devuelve el identificador del expediente existente y el estado actual de sus documentos.",
    "La aplicación registra el resultado de la validación y la fecha de actualización del expediente.",
  ])(
    "accepts a statement-only Spanish observable criterion: %s",
    (statement) => {
      expect(hasObservableAcceptanceCriterion(statementOnly(statement))).toBe(
        true,
      );
    },
  );

  it.each([
    "El sistema debe responder.",
    "Una experiencia sencilla y eficiente para todos los usuarios que consultan su información.",
    "La información está debidamente organizada para facilitar el trabajo de todos los participantes.",
    "La información queda registrada como una descripción general de la experiencia del usuario.",
  ])(
    "rejects short or vague Spanish without an observable verb: %s",
    (statement) => {
      expect(hasObservableAcceptanceCriterion(statementOnly(statement))).toBe(
        false,
      );
    },
  );

  it.each([
    "The service must return the existing dossier identifier and current document status.",
    "The application shall preserve the recorded account status when reopening the request.",
    "When the request succeeds, then the existing dossier identifier is visible to the user.",
    "Verify that the confirmed status is retained when the user reopens the application.",
    "The lookup returns the current document status for the existing application identifier.",
    "The application records the validation result and update timestamp in the dossier history.",
  ])(
    "preserves existing statement-only English recognition: %s",
    (statement) => {
      expect(hasObservableAcceptanceCriterion(statementOnly(statement))).toBe(
        true,
      );
    },
  );

  it("preserves the length boundary and explicit Given/When path in either language", () => {
    expect(
      hasObservableAcceptanceCriterion(
        statementOnly("The service must return an identifier."),
      ),
    ).toBe(false);
    const statement =
      "El estado confirmado permanece visible al abrir otra vez la solicitud del cliente.";
    expect(
      hasObservableAcceptanceCriterion({
        statement,
        given: "Una solicitud existente",
        when: "Se abre la solicitud",
      }),
    ).toBe(true);
    expect(
      hasObservableAcceptanceCriterion({
        statement,
        given: "   ",
        when: "Se abre la solicitud",
      }),
    ).toBe(false);
    expect(
      hasObservableAcceptanceCriterion({
        statement: "Resultado visible.",
        given: "Una solicitud",
        when: "Se abre",
      }),
    ).toBe(false);
  });

  it("uses the identical Spanish result for formal testability and workspace completeness", () => {
    const project = createDemoProject();
    const prd = project.prd!;
    const requirement = prd.requirements[0]!;
    const source = project.sources.find(
      (entry) =>
        entry.included &&
        entry.extractionStatus === "Extracted" &&
        entry.chunks.length,
    )!;
    const chunk = source.chunks[0]!;
    requirement.sourceReferences = [
      {
        documentId: source.documentId,
        chunkId: chunk.chunkId,
        pageNumber: chunk.pageNumber,
        sectionHeading: chunk.sectionHeading,
        shortEvidenceSnippet: chunk.text.slice(0, 120),
        sourceAuthority: source.authority,
      },
    ];
    requirement.acceptanceCriteria = [
      {
        criterionId: "AC-SPANISH-001",
        statement:
          "La consulta devuelve el identificador del expediente existente y el estado actual de sus documentos.",
        given: null,
        when: null,
        then: null,
        reviewStatus: "Draft",
      },
    ];
    prd.requirements = [requirement];
    const metric = calculateQualityReport(project).metrics.find(
      (entry) => entry.metricId === "requirement-testability",
    )!;
    const workspace = projectWorkspace(project);
    expect(metric).toMatchObject({ numerator: 1, denominator: 1 });
    expect(workspace.requirementCompleteness).toEqual({
      completed: 1,
      total: 1,
      percent: 100,
    });
    expect(
      workspace.gaps.some(
        (gap) => gap.id === `acceptance-${requirement.requirementId}`,
      ),
    ).toBe(false);
    requirement.acceptanceCriteria[0]!.statement =
      "Una experiencia fácil para todas las personas que utilizan la aplicación de negocio.";
    expect(
      calculateQualityReport(project).metrics.find(
        (entry) => entry.metricId === "requirement-testability",
      ),
    ).toMatchObject({ numerator: 0, denominator: 1 });
    expect(projectWorkspace(project).requirementCompleteness.completed).toBe(0);
  });
});
