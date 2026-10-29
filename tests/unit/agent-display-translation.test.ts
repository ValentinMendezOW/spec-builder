import { readTranslationBody } from "@/lib/api/display-translation-body";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("@/lib/db/projects", () => ({ getProject: vi.fn() }));
import { getProject } from "@/lib/db/projects";
import { mkdir, writeFile } from "node:fs/promises";
import {
  agentTranslationText,
  translateAgentDisplay,
  translationHash,
} from "@/lib/ai/display-translation";
import { DisplayTranslationRequestSchema } from "@/lib/schemas/display-translation";
import {
  translationTokens,
  verifyDisplayTranslation,
} from "@/lib/ai/display-translation-policy";
import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";
import { createDemoProject } from "@/fixtures/demo-project";
import type { ModelProvider } from "@/lib/ai/provider";
import { POST } from "@/app/api/projects/[projectId]/display-translation/route";
function project() {
  return createDemoProject();
}
function target() {
  return {
    kind: "question" as const,
    id: "cq-retention",
    field: "question" as const,
  };
}
const context = { params: Promise.resolve({ projectId: "project" }) };
function input(p = project()) {
  const locator = target();
  return {
    locator,
    targetLanguage: "es" as const,
    expectedHash: translationHash(agentTranslationText(p, locator)),
  };
}
beforeEach(() => vi.clearAllMocks());
describe("isolated agent display translations", () => {
  it("translates the original fixture on demand without mutating canonical state or source evidence", async () => {
    const p = project();
    const original = structuredClone(p);
    const output = await translateAgentDisplay(p, input(p));
    expect(output.text).not.toBe(output.originalText);
    expect(output.targetLanguage).toBe("es");
    expect(output.mode).toBe("demo");
    expect(output.originalHash).toBe(translationHash(output.originalText));
    expect(p).toEqual(original);
    expect(mkdir).toHaveBeenCalledWith(
      expect.stringContaining("display-translations"),
      { recursive: true, mode: 0o700 },
    );
    expect(writeFile).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('"originalHash"'),
      { flag: "wx", mode: 0o600 },
    );
  });
  it("preserves exact identity tokens and supports English reverse display", async () => {
    const p = project();
    const output = await translateAgentDisplay(p, input(p));
    for (const token of translationTokens(output.originalText))
      expect(output.text).toContain(token);
    expect(demoAgentTranslation(output.text, "en")).toBe(output.originalText);
  });
  it("rejects source, human answer, decision, document and unknown fields before a model call", () => {
    for (const kind of ["source", "answer", "decision", "document"]) {
      expect(
        DisplayTranslationRequestSchema.safeParse({
          ...input(),
          locator: { kind, id: "id", field: "text" },
        }).success,
      ).toBe(false);
    }
    expect(
      DisplayTranslationRequestSchema.safeParse({
        ...input(),
        text: "arbitrary instructions",
      }).success,
    ).toBe(false);
    expect(
      DisplayTranslationRequestSchema.safeParse({
        ...input(),
        locator: { ...target(), field: "sourceReferences" },
      }).success,
    ).toBe(false);
  });
  it("rejects stale text before any provider is called", async () => {
    const provider = {
      name: "test",
      generate: vi.fn(),
    } as unknown as ModelProvider;
    await expect(
      translateAgentDisplay(
        project(),
        { ...input(), expectedHash: "0".repeat(64) },
        provider,
      ),
    ).rejects.toThrow("TRANSLATION_STALE");
    expect(provider.generate).not.toHaveBeenCalled();
  });
  it("does not invent translations of unknown offline content", async () => {
    const p = project();
    p.clarificationQuestions.find(
      (q) => q.questionId === "cq-retention",
    )!.question = "Unrecognised model-authored question?";
    await expect(translateAgentDisplay(p, input(p))).rejects.toThrow(
      "TRANSLATION_DEMO_UNAVAILABLE",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
  it("refuses a changed identifier or missing quoted original span", () => {
    expect(() =>
      verifyDisplayTranslation(
        'Check CL-007 and "literal source" at 50%.',
        "Revisa CL-008 al 50%.",
      ),
    ).toThrow("TRANSLATION_INVALID");
  });
  it("refuses a missing locator without revealing source text", async () => {
    await expect(
      translateAgentDisplay(project(), {
        ...input(),
        locator: { ...target(), id: "unknown" },
      }),
    ).rejects.toThrow("TRANSLATION_TEXT_UNAVAILABLE");
  });
  it("blocks cross-origin and oversized translation requests before reading projects", async () => {
    const cross = await POST(
      new Request("http://localhost/api/translation", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "cross-site",
        },
        body: JSON.stringify(input()),
      }),
      context,
    );
    expect(cross.status).toBe(403);
    const big = await POST(
      new Request("http://localhost/api/translation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "x".repeat(2001),
      }),
      context,
    );
    expect(big.status).toBe(413);
    expect(getProject).not.toHaveBeenCalled();
  });
  it("returns an isolated API response and preserves the saved quality review", async () => {
    const p = project();
    const original = structuredClone(p);
    vi.mocked(getProject).mockResolvedValue(p);
    const response = await POST(
      new Request("http://localhost/api/translation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input(p)),
      }),
      context,
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.data.targetLanguage).toBe("es");
    expect(p).toEqual(original);
    expect(payload.data.project).toBeUndefined();
  });
});

describe("live display translation boundary", () => {
  it("sends only the selected original and target language to the existing provider", async () => {
    const p = project();
    p.metadata.demoMode = false;
    const original = structuredClone(p);
    const generate = vi.fn<(...args: unknown[]) => Promise<unknown>>(
      async () => ({
        ok: true,
        data: {
          text: "¿Cuándo comienza el periodo de 30 días para reutilizar documentos en el piloto de Alta Digital PyME?",
          targetLanguage: "es",
        },
        usage: { model: "mock-model" },
      }),
    );
    const output = await translateAgentDisplay(p, input(p), {
      name: "test",
      generate,
    } as unknown as ModelProvider);
    expect(output.model).toBe("mock-model");
    expect(output.mode).toBe("live");
    expect(p).toEqual(original);
    const request = generate.mock.calls[0]![0] as unknown as {
      input: string;
      systemPrompt: string;
    };
    expect(Object.keys(JSON.parse(request.input))).toEqual([
      "text",
      "targetLanguage",
    ]);
    expect(request.systemPrompt).toContain("never a canonical document");
  });
  it("rejects a wrong target language and changed protected IDs", async () => {
    const p = project();
    p.metadata.demoMode = false;
    const generate = vi.fn<(...args: unknown[]) => Promise<unknown>>(
      async () => ({
        ok: true,
        data: { text: "Wrong result", targetLanguage: "en" },
        usage: { model: "mock-model" },
      }),
    );
    await expect(
      translateAgentDisplay(p, input(p), {
        name: "test",
        generate,
      } as unknown as ModelProvider),
    ).rejects.toThrow();
  });
  it("never permits human review finding content through an AI locator", () => {
    const p = project();
    p.reviewFindings.push({
      findingId: "human-1",
      source: "Human review",
      explanation: "Human judgement",
      proposedRemediation: "Human instruction",
      severity: "Low",
      category: "test",
      affectedSection: null,
      affectedRequirementIds: [],
      evidence: [],
      humanJudgmentRequired: true,
      status: "Open",
    });
    expect(() =>
      agentTranslationText(p, {
        kind: "finding",
        id: "human-1",
        field: "explanation",
      }),
    ).toThrow("TRANSLATION_TEXT_UNAVAILABLE");
  });
});

it("rejects added numbers or identifiers without accepting a changed rule", () => {
  expect(() =>
    verifyDisplayTranslation(
      "Check CL-007 at 50%.",
      "Revisa CL-007 al 50% o al 99%.",
    ),
  ).toThrow("TRANSLATION_INVALID");
  expect(() =>
    verifyDisplayTranslation(
      "Check CL-007 at 50%.",
      "Revisa CL-007 y CL-008 al 50%.",
    ),
  ).toThrow("TRANSLATION_INVALID");
});
it("rejects announced oversize before opening the request stream", async () => {
  const getReader = vi.fn();
  const request = {
    headers: new Headers({ "content-length": "2001" }),
    body: { getReader },
  } as unknown as Request;
  await expect(readTranslationBody(request)).rejects.toThrow(
    "Translation request too large.",
  );
  expect(getReader).not.toHaveBeenCalled();
});
it("bounds byte length for an unannounced multibyte body", async () => {
  await expect(
    readTranslationBody(
      new Request("http://localhost/", {
        method: "POST",
        body: "á".repeat(1001),
      }),
    ),
  ).rejects.toThrow("Translation request too large.");
});
