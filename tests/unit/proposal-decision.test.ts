import { describe, expect, it } from "vitest";
import { createDemoStarterProject } from "@/fixtures/demo-project";
import { runDemoAction } from "@/lib/workflow/run-demo-action";
import { recordProjectDecision } from "@/lib/workflow/decision-trace";
import { recordActionDecision } from "@/lib/workflow/action-decisions";

function proposal() {
  const project = runDemoAction(
    createDemoStarterProject(),
    "analyze-readiness",
  );
  const question = project.clarificationQuestions.find(
    (entry) => entry.purpose !== "Contradiction",
  )!;
  const next = recordProjectDecision(project, project, {
    kind: "proposal",
    summary: "Prepared a proposed response.",
    rationale: "Human review required.",
    correlationId: "proposal-test-request",
    actor: {
      actorId: "demo-model",
      actorType: "Model",
      actorDisplayName: "Demo provider",
      actorRole: null,
      identityKind: "model",
    },
    items: [{ kind: "question", id: question.questionId }],
    proposedContent: [
      {
        questionId: question.questionId,
        text: "The owner will review the confirmed scope before drafting.",
        basis: "Proposed assumption",
      },
    ],
  });
  return { project: next, question, event: next.auditEvents.at(-1)! };
}

describe("explicit AI proposal acceptance", () => {
  it("links the human-reviewed response to the original model proposal without approving", () => {
    const { project, question, event } = proposal();
    const payload = {
      questionId: question.questionId,
      response:
        "The named owner reviewed this scope and records the proposed assumption for follow-up.",
      disposition: "Continue with assumption",
      proposalEventId: event.eventId,
    };
    const answered = runDemoAction(project, "answer-clarification", {
      ...payload,
      disposition: "Continue with assumption",
      actorId: "ana",
      actorDisplayName: "Ana",
    });
    const recorded = recordActionDecision(
      project,
      answered,
      "answer-clarification",
      payload,
      "accept-proposal-request",
      {
        actorId: "ana",
        actorType: "Human",
        actorDisplayName: "Ana",
        actorRole: "App Owner",
        identityKind: "local-declared",
      },
    );
    expect(recorded.auditEvents.at(-1)?.decision).toMatchObject({
      kind: "proposal-acceptance",
      proposalEventId: event.eventId,
    });
    expect(
      recorded.auditEvents.find((entry) => entry.eventId === event.eventId),
    ).toEqual(event);
    expect(recorded.approvals).toEqual([]);
  });
  it.each(["different-item", "previous-run", "missing"])(
    "rejects a %s proposal reference",
    (variant) => {
      const { project, question, event } = proposal();
      if (variant === "previous-run") event.runId = "old-workflow-run";
      const payload = {
        questionId:
          variant === "different-item"
            ? "unknown-question"
            : question.questionId,
        response: "Explicitly reviewed proposed response.",
        proposalEventId:
          variant === "missing" ? "unknown-proposal" : event.eventId,
      };
      expect(() =>
        recordActionDecision(
          project,
          project,
          "answer-clarification",
          payload,
          "reject-proposal-request",
        ),
      ).toThrow(/reviewed item/);
      expect(project.approvals).toEqual([]);
    },
  );
});
