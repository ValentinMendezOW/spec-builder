import { afterAll, describe, expect, it } from "vitest";
import { POST as actionRoute } from "@/app/api/projects/[projectId]/actions/route";
import { createPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";
import { executeProjectAction } from "@/lib/api/project-service";
import {
  deleteProject,
  getDecisionSnapshot,
  getProject,
  persistProjectSnapshot,
} from "@/lib/db/projects";
import { prisma } from "@/lib/db/client";
import type { CanonicalProject } from "@/lib/schemas";
import { evaluateCanonicalExportApproval } from "@/lib/workflow/export-approval";
import { isEligibleForTargetedRevision } from "@/lib/workflow/revision-policy";

const projectIds: string[] = [];
const ana = { id: "local-ana", name: "Ana López", role: "App Owner" };
const luis = { id: "local-luis", name: "Luis Pérez", role: "Tech Lead" };

async function project() {
  const example = createPreparedBrdExample("es");
  projectIds.push(example.metadata.projectId);
  return persistProjectSnapshot(example);
}

function request(
  projectId: string,
  action: string,
  payload: Record<string, unknown>,
  actor: unknown,
  correlation: string,
) {
  return actionRoute(
    new Request(`http://localhost/api/projects/${projectId}/actions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-correlation-id": correlation,
        "x-specbuilder-actor": encodeURIComponent(JSON.stringify(actor)),
      },
      body: JSON.stringify({ action, payload }),
    }),
    { params: Promise.resolve({ projectId }) },
  );
}

afterAll(async () => {
  for (const id of projectIds) await deleteProject(id).catch(() => undefined);
  await prisma.$disconnect();
});

describe.sequential("recorded API decisions and actual identity", () => {
  it("records successive named editors without deriving identity from their roles, and retries do not edit twice", async () => {
    const initial = await project();
    const projectId = initial.metadata.projectId;
    const requirement = initial.prd!.requirements[0]!;
    const edit = {
      requirementId: requirement.requirementId,
      description: `${requirement.requirementStatement} La revisión conserva el alcance documentado.`,
      changeReason: "Aclarar el alcance durante la revisión conjunta.",
    };
    const firstResponse = await request(
      projectId,
      "SAVE_PRD",
      edit,
      ana,
      "trace-edit-ana-1",
    );
    expect(firstResponse.status).toBe(200);
    const first = (await firstResponse.json()).data as CanonicalProject;
    const firstDecision = first.auditEvents.at(-1)!;
    expect(firstDecision).toMatchObject({
      actorId: ana.id,
      actorDisplayName: ana.name,
      actorRole: ana.role,
      identityKind: "local-declared",
      decision: { kind: "requirement-edit", rationale: edit.changeReason },
    });
    expect(first.prdVersions).toHaveLength(initial.prdVersions.length + 1);
    expect(first.prdVersions.at(-1)!.actor).toBe(ana.name);
    expect(
      (
        await getDecisionSnapshot(
          projectId,
          firstDecision.decision!.beforeSnapshot.snapshotId,
        )
      ).prd,
    ).toEqual(initial.prd);
    expect(
      (
        await getDecisionSnapshot(
          projectId,
          firstDecision.decision!.afterSnapshot.snapshotId,
        )
      ).prd,
    ).toEqual(first.prd);

    const replay = await request(
      projectId,
      "SAVE_PRD",
      edit,
      ana,
      "trace-edit-ana-1",
    );
    expect(replay.status).toBe(200);
    const replayed = (await replay.json()).data as CanonicalProject;
    expect(replayed.prdVersions).toEqual(first.prdVersions);
    expect(replayed.auditEvents).toEqual(first.auditEvents);
    const changed = await request(
      projectId,
      "SAVE_PRD",
      { ...edit, description: "Otro cambio" },
      ana,
      "trace-edit-ana-1",
    );
    expect(changed.status).toBe(409);

    const secondResponse = await request(
      projectId,
      "SAVE_PRD",
      {
        ...edit,
        description: `${edit.description} Validado el vínculo con el requisito.`,
        changeReason: "Precisar el vínculo con la fuente.",
      },
      luis,
      "trace-edit-luis-2",
    );
    expect(secondResponse.status).toBe(200);
    const second = (await secondResponse.json()).data as CanonicalProject;
    expect(second.auditEvents.at(-1)).toMatchObject({
      actorId: luis.id,
      actorDisplayName: luis.name,
      actorRole: luis.role,
      decision: { supersedesEventId: firstDecision.eventId },
    });
    expect(
      second.auditEvents.find(
        (event) => event.eventId === firstDecision.eventId,
      ),
    ).toEqual(firstDecision);
    expect(second.prdVersions.at(-2)!.actor).toBe(ana.name);
    expect(second.prdVersions.at(-1)!.actor).toBe(luis.name);
    expect(evaluateCanonicalExportApproval(second).allowed).toBe(false);
  });

  it("rejects browser-supplied authenticated identity and retains history when a new scope starts", async () => {
    const initial = await project();
    const id = initial.metadata.projectId;
    const invalid = await request(
      id,
      "START_NEW_VERSION",
      { reason: "Revisar el alcance del siguiente ciclo." },
      { ...ana, identityKind: "authenticated" },
      "trace-spoof-identity",
    );
    expect(invalid.status).toBe(422);
    expect((await getProject(id)).prdVersions).toEqual(initial.prdVersions);
    const valid = await request(
      id,
      "START_NEW_VERSION",
      {
        reason: "Incluir otro canal tras revisar el alcance.",
        targetAudience: [
          "Personas físicas con actividad empresarial",
          "Representantes legales",
        ],
      },
      ana,
      "trace-new-cycle",
    );
    expect(valid.status).toBe(200);
    const next = (await valid.json()).data as CanonicalProject;
    expect(next.prd).toBeNull();
    expect(next.prdVersions).toEqual(initial.prdVersions);
    expect(next.intakeArchives).toHaveLength(initial.intakeArchives.length + 1);
    expect(next.auditEvents.at(-1)).toMatchObject({
      actorDisplayName: ana.name,
      decision: { kind: "new-version", documentVersion: initial.prd!.version },
    });
    expect(evaluateCanonicalExportApproval(next).allowed).toBe(false);
  });

  it("retains exact-version human approval and closes exports when a new version begins", async () => {
    let current = await project();
    const id = current.metadata.projectId;
    current = await executeProjectAction(
      id,
      "RUN_REVIEW",
      {},
      { demoMode: true },
    );
    if (current.reviewFindings.some(isEligibleForTargetedRevision))
      current = await executeProjectAction(
        id,
        "APPLY_REVISION",
        {},
        { demoMode: true },
      );
    for (const finding of current.reviewFindings.filter(
      (entry) => entry.status === "Open" && entry.humanJudgmentRequired,
    )) {
      const response = await request(
        id,
        "OVERRIDE_BLOCKER",
        {
          findingId: finding.findingId,
          rationale:
            "He revisado la evidencia y acepto la decisión documentada para esta prueba.",
        },
        ana,
        `trace-override-${finding.findingId}`,
      );
      expect(response.status).toBe(200);
      current = (await response.json()).data as CanonicalProject;
    }
    if (current.workflowRuns.at(-1)!.state !== "HUMAN_REVIEW")
      current = await executeProjectAction(
        id,
        "REQUEST_HUMAN_REVIEW",
        {},
        { demoMode: true },
      );
    expect(evaluateCanonicalExportApproval(current).allowed).toBe(false);
    const response = await request(
      id,
      "APPROVE_PRD",
      {
        confirmed: true,
        version: current.prd!.version,
        approvalRationale:
          "He revisado esta versión exacta y autorizo su exportación.",
      },
      ana,
      "trace-human-approval",
    );
    expect(response.status).toBe(200);
    const approved = await getProject(id);
    expect(approved.prd!.approval).toMatchObject({
      actorId: ana.id,
      actorDisplayName: ana.name,
      persona: ana.role,
    });
    expect(approved.auditEvents.at(-1)).toMatchObject({
      actorType: "Human",
      actorDisplayName: ana.name,
      decision: { kind: "approval" },
    });
    expect(evaluateCanonicalExportApproval(approved).allowed).toBe(true);
    const tampered = structuredClone(approved);
    tampered.prd!.requirements[0]!.requirementStatement +=
      " Change after approval.";
    expect(evaluateCanonicalExportApproval(tampered).allowed).toBe(false);
    const reset = await request(
      id,
      "START_NEW_VERSION",
      {
        reason:
          "Nueva revisión de alcance con la aprobación anterior conservada.",
      },
      ana,
      "trace-after-approval",
    );
    expect(reset.status).toBe(200);
    const next = (await reset.json()).data as CanonicalProject;
    expect(next.approvals).toEqual(approved.approvals);
    expect(
      next.auditEvents.find(
        (event) => event.eventId === approved.auditEvents.at(-1)!.eventId,
      ),
    ).toEqual(approved.auditEvents.at(-1));
    expect(evaluateCanonicalExportApproval(next).allowed).toBe(false);
  });
});
