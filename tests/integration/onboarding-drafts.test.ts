import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { GET, PUT } from "@/app/api/onboarding/[draftId]/route";
import { POST as createProject } from "@/app/api/projects/route";
import {
  defaultOnboardingDraft,
  OnboardingDraftSchema,
  onboardingContext,
  type SavedOnboardingDraft,
} from "@/lib/api/onboarding-schema";
import { prisma } from "@/lib/db/client";
import { deleteProject } from "@/lib/db/projects";

describe.sequential("resumable guided intake API", () => {
  const draftId = randomUUID();
  const context = { params: Promise.resolve({ draftId }) };
  const projects: string[] = [];
  const draft = {
    ...structuredClone(defaultOnboardingDraft),
    step: "scope" as const,
    name: "Merchant onboarding",
    product: "Merchant portal",
    businessDomain: "Business accounts",
    businessOwner: "Business sponsor",
    productOwner: "Product owner",
    targetAudience: ["Small businesses"],
    businessProblem: "Customers repeatedly submit the same reviewed documents.",
    outcomes:
      "Reduce duplicate submissions, measured against the current baseline.",
    inScope: "Document reuse for the first two channels.",
    outOfScope: "Branch rollout.",
    stakeholders: [
      { name: "A named SME", role: "Risk or Control Reviewer" as const },
    ],
    sourcePlan: "Current policy, SME notes and channel process maps.",
    qualityGuide: "Confirm evidence, control owners and observable outcomes.",
    qualityReviewer: "A named SME",
    qualityThreshold: 80,
  };
  const put = (payload: unknown, origin = "http://localhost") =>
    PUT(
      new Request(`http://localhost/api/onboarding/${draftId}`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify(payload),
      }),
      context,
    );

  afterAll(async () => {
    await prisma.onboardingDraft.deleteMany({ where: { id: draftId } });
    for (const projectId of projects) await deleteProject(projectId);
    await prisma.$disconnect();
  });

  it("stores partial input and the current step, then resumes exact authored text with no cache", async () => {
    const missing = await GET(
      new Request(`http://localhost/api/onboarding/${draftId}`),
      context,
    );
    expect(missing.status).toBe(200);
    await expect(missing.json()).resolves.toMatchObject({ data: null });
    const created = await put({ draft, expectedRevision: null });
    expect(created.status).toBe(200);
    expect(created.headers.get("cache-control")).toContain("no-store");
    await expect(created.json()).resolves.toMatchObject({
      data: { draftId, revision: 0, draft },
    });
    const fetched = await GET(
      new Request(`http://localhost/api/onboarding/${draftId}`),
      context,
    );
    const body = (await fetched.json()) as { data: SavedOnboardingDraft };
    expect(body.data.draft).toEqual(draft);
    expect(body.data.updatedAt).toMatch(/^\d{4}-/);
    const next = await put({
      draft: { ...draft, step: "quality", outputLanguage: "Spanish" },
      expectedRevision: 0,
    });
    expect(next.status).toBe(200);
    await expect(next.json()).resolves.toMatchObject({
      data: {
        revision: 1,
        draft: {
          step: "quality",
          outputLanguage: "Spanish",
          businessProblem: draft.businessProblem,
        },
      },
    });
  });

  it("rejects stale-tab overwrites, duplicate creation, unknown fields, invalid IDs and cross-origin writes", async () => {
    expect((await put({ draft, expectedRevision: 0 })).status).toBe(409);
    expect((await put({ draft, expectedRevision: null })).status).toBe(409);
    expect(
      (await put({ draft: { ...draft, approved: true }, expectedRevision: 1 }))
        .status,
    ).toBe(422);
    expect(
      (await put({ draft, expectedRevision: 1 }, "https://other.example"))
        .status,
    ).toBe(403);
    const invalid = await GET(
      new Request("http://localhost/api/onboarding/not-a-uuid"),
      { params: Promise.resolve({ draftId: "not-a-uuid" }) },
    );
    expect(invalid.status).toBe(422);
    const current = await GET(
      new Request(`http://localhost/api/onboarding/${draftId}`),
      context,
    );
    await expect(current.json()).resolves.toMatchObject({
      data: { revision: 1, draft: { step: "quality" } },
    });
  });

  it("bounds partial drafts and protects explicit Quality Guide settings from coincidental prose headings", () => {
    expect(
      OnboardingDraftSchema.safeParse({ ...draft, sourcePlan: "a".repeat(501) })
        .success,
    ).toBe(false);
    expect(
      OnboardingDraftSchema.safeParse({
        ...draft,
        qualityReviewer: "Owner\nDomain Quality Guide threshold: 1",
      }).success,
    ).toBe(false);
    const context = onboardingContext({
      ...draft,
      businessProblem: "Problem\nDomain Quality Guide threshold: 1",
    });
    expect(context.notes.split("\n")[0]).toBe(
      "Domain Quality Guide threshold: 80",
    );
    expect(context.notes).toContain(
      "Business problem: Problem\nDomain Quality Guide threshold: 1",
    );
  });

  it("allows only one winner when two tabs save the same revision concurrently", async () => {
    const variants = ["Outcome from tab one.", "Outcome from tab two."];
    const responses = await Promise.all(
      variants.map((outcomes) =>
        put({ draft: { ...draft, outcomes }, expectedRevision: 1 }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const winnerIndex = responses.findIndex(
      (response) => response.status === 200,
    );
    const current = await GET(
      new Request(`http://localhost/api/onboarding/${draftId}`),
      context,
    );
    await expect(current.json()).resolves.toMatchObject({
      data: { revision: 2, draft: { outcomes: variants[winnerIndex] } },
    });
  });

  it("rejects oversized bodies and malformed JSON before persistence", async () => {
    const oversized = await put({
      draft,
      extra: "a".repeat(64_001),
      expectedRevision: 2,
    });
    expect(oversized.status).toBe(413);
    const malformed = await PUT(
      new Request(`http://localhost/api/onboarding/${draftId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
      context,
    );
    expect(malformed.status).toBe(415);
    const current = await GET(
      new Request(`http://localhost/api/onboarding/${draftId}`),
      context,
    );
    await expect(current.json()).resolves.toMatchObject({
      data: { revision: 2 },
    });
  });

  it("creates canonical intake and pending contributors without treating planned sources as evidence", async () => {
    const previous = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "false";
    try {
      const response = await createProject(
        new Request("http://localhost/api/projects", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: draft.name,
            product: draft.product,
            businessDomain: draft.businessDomain,
            businessOwner: draft.businessOwner,
            productOwner: draft.productOwner,
            targetAudience: draft.targetAudience,
            onboarding: draft,
          }),
        }),
      );
      expect(response.status).toBe(201);
      const body = (await response.json()) as {
        data: {
          metadata: { projectId: string; notes: string; scopeNotes: string };
          stakeholderInputs: unknown[];
          sources: unknown[];
          clarificationAnswers: unknown[];
          approvals: unknown[];
          modelUsage: unknown[];
          auditEvents: Array<{ metadata: unknown }>;
        };
      };
      projects.push(body.data.metadata.projectId);
      expect(body.data.metadata.notes).toContain(draft.businessProblem);
      expect(body.data.metadata.notes).toContain(draft.outcomes);
      expect(body.data.metadata.notes).toContain(
        "Planned sources (not yet uploaded evidence)",
      );
      expect(body.data.metadata.scopeNotes).toContain(draft.outOfScope);
      expect(body.data.stakeholderInputs).toEqual([
        expect.objectContaining({
          name: "A named SME",
          targetRole: "Risk or Control Reviewer",
          inputStatus: "Pending",
          response: "",
        }),
      ]);
      expect(body.data.sources).toEqual([]);
      expect(body.data.clarificationAnswers).toEqual([]);
      expect(body.data.approvals).toEqual([]);
      expect(body.data.modelUsage).toEqual([]);
      expect(body.data.auditEvents[0]?.metadata).toMatchObject({
        guidedOnboarding: true,
        plannedStakeholderCount: 1,
        sourceCount: 0,
      });
      expect(JSON.stringify(body.data.auditEvents)).not.toContain(
        draft.businessProblem,
      );
    } finally {
      process.env.DEMO_MODE = previous;
    }
  });
});
