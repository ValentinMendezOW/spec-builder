import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExperiencePhases } from "@/components/ExperiencePhases";
import {
  createDemoProject,
  createDemoStarterProject,
} from "@/fixtures/demo-project";
import {
  experiencePhase,
  phaseLabel,
  phaseStatusLabel,
} from "@/lib/ux/experience-phases";
import { gapResponsibility } from "@/lib/ux/gap-responsibility";
import { matchingExports } from "@/lib/ux/export-catalogue";
import { projectWorkspace } from "@/lib/ux/workspace";
import { runDemoAction } from "@/lib/workflow";
import { startNewVersion } from "@/lib/workflow/start-new-version";
import type { CanonicalProject } from "@/lib/schemas";
import type { WorkspaceGap } from "@/lib/ux/workspace-schema";

function readyProject() {
  let project = runDemoAction(createDemoStarterProject(), "analyze-readiness");
  for (const question of project.clarificationQuestions.filter(
    (entry) => entry.status === "Open",
  )) {
    project = runDemoAction(project, "answer-clarification", {
      questionId: question.questionId,
      disposition: "Answered",
      response:
        "The accountable contributor confirms this decision and its evidence.",
    });
  }
  return project;
}

function phase(project: CanonicalProject, selectedView = "dashboard") {
  return experiencePhase({
    state: project.workflowRuns.at(-1)!.state,
    hasDocument: Boolean(project.prd),
    workspace: projectWorkspace(project),
    selectedView,
  });
}

describe("two visual phases of the existing workflow", () => {
  it("keeps ready-to-generate in definition without reporting a draft or approval", () => {
    const project = readyProject();
    const before = structuredClone(project);
    const workspace = projectWorkspace(project);
    expect(project.workflowRuns.at(-1)?.state).toBe("READY_TO_GENERATE");
    expect(phase(project)).toMatchObject({
      current: "definition",
      selected: "definition",
      status: "ready",
    });
    expect(
      workspace.stages.find((stage) => stage.id === "discovery")?.status,
    ).toBe("complete");
    expect(
      workspace.stages.find((stage) => stage.id === "drafting")?.status,
    ).toBe("current");
    expect(
      workspace.stages
        .filter((stage) => ["approval", "export"].includes(stage.id))
        .every((stage) => stage.status === "upcoming"),
    ).toBe(true);
    expect(workspace.documentCompleteness).toMatchObject({
      completed: 0,
      total: 0,
    });
    expect(workspace.exportDecision.allowed).toBe(false);
    expect(project).toEqual(before);
  });

  it.each([false, true])(
    "represents failed and blocked runs with hasDocument=%s without clearing saved progress",
    (hasDocument) => {
      const project = hasDocument
        ? createDemoProject()
        : createDemoStarterProject();
      for (const state of ["FAILED", "BLOCKED"] as const) {
        project.workflowRuns.at(-1)!.state = state;
        const before = structuredClone(project);
        const workspace = projectWorkspace(project);
        expect(phase(project)).toMatchObject({
          current: hasDocument ? "requirements" : "definition",
          status: state === "FAILED" ? "failed" : "blocked",
        });
        expect(
          workspace.stages.find((stage) => stage.id === workspace.currentStage)
            ?.status,
        ).toBe("blocked");
        expect(
          workspace.stages.find((stage) => stage.id === "drafting")?.status ===
            "complete",
        ).toBe(hasDocument);
        expect(workspace.exportDecision.allowed).toBe(false);
        expect(project).toEqual(before);
      }
    },
  );

  it("distinguishes selected phase from persisted current phase and active generation", () => {
    const ready = readyProject();
    expect(phase(ready, "exports")).toEqual({
      current: "definition",
      selected: "requirements",
      status: "ready",
    });
    expect(phase(ready, "traceability").selected).toBe("definition");
    ready.workflowRuns.at(-1)!.state = "GENERATING";
    expect(phase(ready, "readiness")).toEqual({
      current: "requirements",
      selected: "definition",
      status: "generating",
    });
    expect(
      projectWorkspace(ready).stages.find((stage) => stage.id === "drafting")
        ?.status,
    ).toBe("current");
    expect(
      experiencePhase({
        state: "READY_TO_GENERATE",
        hasDocument: false,
        selectedView: "settings",
        operation: "GENERATE_PRD",
      }),
    ).toEqual({
      current: "requirements",
      selected: null,
      status: "generating",
    });
    expect(
      experiencePhase({
        state: "GENERATED",
        hasDocument: true,
        selectedView: "quality-review",
        operation: "RUN_REVIEW",
      }),
    ).toEqual({
      current: "requirements",
      selected: "requirements",
      status: "reviewing",
    });
  });

  it("returns a new document cycle to definition while preserving version history", () => {
    const project = createDemoProject();
    const before = structuredClone(project);
    const next = startNewVersion(project, {
      reason: "Revisit channels and the pending product boundaries.",
      outputLanguage: "Spanish",
    });
    expect(phase(project, "readiness")).toMatchObject({
      current: "requirements",
      selected: "definition",
    });
    expect(phase(next, "readiness")).toEqual({
      current: "definition",
      selected: "definition",
      status: "defining",
    });
    expect(projectWorkspace(next).documentCompleteness).toEqual({
      completed: 0,
      total: 0,
      percent: 0,
    });
    expect(next.prdVersions).toEqual(before.prdVersions);
    expect(next.approvals).toEqual(before.approvals);
    expect(next.intakeArchives.at(-1)?.metadata).toEqual(before.metadata);
    expect(project).toEqual(before);
  });

  it.each(["en", "es"] as const)(
    "renders phase labels and status only in %s without invoking navigation",
    (language) => {
      let navigations = 0;
      const html = renderToStaticMarkup(
        createElement(ExperiencePhases, {
          state: "READY_TO_GENERATE",
          hasDocument: false,
          workspace: null,
          selectedView: "exports",
          operation: null,
          language,
          onNavigate: () => {
            navigations++;
          },
        }),
      );
      expect(html).toContain(
        phaseLabel("definition", language).replaceAll("&", "&amp;"),
      );
      expect(html).toContain(
        phaseLabel("requirements", language).replaceAll("&", "&amp;"),
      );
      expect(html).toContain(phaseStatusLabel("ready", language));
      expect(html).not.toContain(
        phaseLabel("definition", language === "en" ? "es" : "en"),
      );
      expect(html).toContain('data-current="true"');
      expect(html).toContain('aria-current="location"');
      expect(navigations).toBe(0);
    },
  );
});

describe("truthful gap ownership and visible export names", () => {
  it("names a participant only for an explicit link and retains the recorded source reference", () => {
    const project = createDemoProject();
    const question = project.clarificationQuestions[0]!;
    const participant = {
      stakeholderId: "stakeholder-owner",
      name: "Recorded product owner",
      targetRole: question.targetRole,
      inputStatus: "Pending" as const,
      response: "",
      updatedAt: project.metadata.updatedAt,
    };
    project.stakeholderInputs.push(participant);
    const gap: WorkspaceGap = {
      id: question.questionId,
      kind: "question",
      detail: question.question,
      target: { kind: "question", id: question.questionId },
      blocks: "draft",
      priority: 0,
    };
    question.stakeholderId = null;
    expect(gapResponsibility(project, gap)).toMatchObject({
      name: null,
      role: question.targetRole,
      participantId: null,
    });
    question.stakeholderId = participant.stakeholderId;
    const before = structuredClone(project);
    expect(gapResponsibility(project, gap)).toEqual({
      name: participant.name,
      role: participant.targetRole,
      participantId: participant.stakeholderId,
      references: question.sourceReferences,
    });
    expect(
      gapResponsibility(project, {
        ...gap,
        target: { kind: "question", id: "missing" },
      }),
    ).toEqual({ name: null, role: null, participantId: null, references: [] });
    expect(project.stakeholderInputs[0]?.inputStatus).toBe("Pending");
    expect(project).toEqual(before);
  });

  it.each(["en", "es"] as const)(
    "matches both analysis formats by the same visible %s title, ignoring accents and case",
    (language) => {
      const title =
        language === "es" ? "Documento de Análisis" : "Analysis Document";
      const normalizedQuery =
        language === "es" ? "DOCUMENTO DE ANALISIS" : "ANALYSIS DOCUMENT";
      const exact = matchingExports(language, title);
      const normalized = matchingExports(language, normalizedQuery);
      expect(exact.map((item) => item.kind)).toEqual([
        "analysis-docx",
        "analysis-pdf",
      ]);
      expect(normalized).toEqual(exact);
      expect(exact.map((item) => item.title)).toEqual([title, title]);
      expect(exact.map((item) => item.format)).toEqual(["DOCX", "PDF"]);
      expect(
        exact.every((item) =>
          item.description.includes(
            language === "es"
              ? "Análisis funcional enriquecido"
              : "Enhanced functional analysis",
          ),
        ),
      ).toBe(true);
      expect(
        matchingExports(
          language,
          language === "es" ? "preguntas pendientes" : "open questions",
        ).map((item) => item.kind),
      ).toEqual(["analysis-docx", "analysis-pdf"]);
      expect(
        matchingExports(
          language,
          language === "es" ? "Analysis Document" : "Documento de Análisis",
        ),
      ).toEqual([]);
    },
  );
});
