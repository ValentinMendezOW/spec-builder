import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as createProject } from "@/app/api/projects/route";
import { GET as getProject } from "@/app/api/projects/[projectId]/route";
import { prisma } from "@/lib/db/client";
import { deleteProject } from "@/lib/db/projects";

describe.sequential("project creation API", () => {
  const previousDemoMode = process.env.DEMO_MODE;
  const validInput = {
    name: "Customer consent PRD",
    product: "Digital onboarding",
    businessDomain: "Retail banking",
    businessOwner: "Business Owner",
    productOwner: "Product Owner",
    targetAudience: ["Retail customers"],
    targetRelease: "Q4 2026",
    outputLanguage: "English",
    prdTemplateId: "prd-standard-v1",
    technologyProfileId: "generic-banking-web-application-v1",
    jiraProjectKey: "CONSENT",
    jiraHierarchyPreference: "Epic > Story",
    riskClassification: "Moderate",
    notes: "Start with customer consent capture.",
  };
  let projectId: string | undefined;
  const demoProjectIds: string[] = [];

  beforeAll(() => {
    process.env.DEMO_MODE = "false";
  });

  afterAll(async () => {
    if (projectId) await deleteProject(projectId);
    for (const demoProjectId of demoProjectIds) {
      await deleteProject(demoProjectId);
    }
    process.env.DEMO_MODE = previousDemoMode;
    await prisma.$disconnect();
  });

  it("creates a project and returns the persisted intake on GET", async () => {
    const created = await createProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-specbuilder-actor": encodeURIComponent(
            JSON.stringify({
              id: "local-creator",
              name: "Ana Rivera",
              role: "App Owner",
            }),
          ),
        },
        body: JSON.stringify(validInput),
      }),
    );

    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      data: { metadata: { projectId: string } };
    };
    projectId = createdBody.data.metadata.projectId;

    const fetched = await getProject(
      new Request(`http://localhost/api/projects/${projectId}`),
      { params: Promise.resolve({ projectId }) },
    );
    expect(fetched.status).toBe(200);
    await expect(fetched.json()).resolves.toMatchObject({
      data: {
        id: projectId,
        state: "DRAFT_INTAKE",
        auditEvents: [
          expect.objectContaining({
            actorId: "local-creator",
            actorDisplayName: "Ana Rivera",
            actorRole: "App Owner",
            identityKind: "local-declared",
          }),
        ],
        metadata: {
          projectId,
          name: "Customer consent PRD",
          product: "Digital onboarding",
          demoMode: false,
        },
        sources: [],
        clarificationQuestions: [],
        prd: null,
        jiraWorkItems: [],
      },
    });
  });

  it("rejects display labels before canonical persistence", async () => {
    const response = await createProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...validInput,
          prdTemplateId: "Banking product PRD v1",
          technologyProfileId: "Generic Banking Web Application",
        }),
      }),
    );
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        details: {
          fieldErrors: {
            prdTemplateId: expect.any(Array),
            technologyProfileId: expect.any(Array),
          },
        },
      },
    });
  });

  it("creates multiple demo-mode projects without reusing the reserved demo slug", async () => {
    process.env.DEMO_MODE = "true";
    try {
      for (let index = 0; index < 2; index += 1) {
        const response = await createProject(
          new Request("http://localhost/api/projects", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(validInput),
          }),
        );
        expect(response.status).toBe(201);
        const body = (await response.json()) as {
          data: {
            metadata: { projectId: string };
            workflowRuns: Array<{ state: string }>;
            sources: Array<{ projectId: string; documentId: string }>;
          };
        };
        demoProjectIds.push(body.data.metadata.projectId);
        expect(body.data.workflowRuns.at(-1)?.state).toBe("SOURCES_INGESTED");
        expect(body.data.sources).toHaveLength(1);
        expect(body.data.sources[0]?.projectId).toBe(
          body.data.metadata.projectId,
        );
      }

      const records = await prisma.project.findMany({
        where: { id: { in: demoProjectIds } },
        select: { slug: true },
      });
      expect(records).toHaveLength(2);
      expect(new Set(records.map((record) => record.slug)).size).toBe(2);
      expect(records.every((record) => record.slug !== "demo")).toBe(true);
    } finally {
      process.env.DEMO_MODE = "false";
    }
  });
});
