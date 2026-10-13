import type OpenAI from "openai";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { OpenAIModelProvider } from "@/lib/ai/openai-model-provider";

const request = {
  projectId: "synthetic-provider-accounting",
  runId: "synthetic-run",
  workflowStep: "authoring" as const,
  promptVersion: "synthetic-authoring-v1",
  systemPrompt: "Synthetic accounting test; no human approval.",
  input: "Synthetic source data that must not appear in logs.",
  schemaName: "synthetic_result",
  schema: z.object({ status: z.literal("ok") }).strict(),
  maxOutputTokens: 30_000,
};
const truncatedUsage = {
  input_tokens: 10_454,
  input_tokens_details: { cached_tokens: 2_304 },
  output_tokens: 12_000,
  output_tokens_details: {},
  total_tokens: 22_454,
};
const repairUsage = {
  input_tokens: 20,
  input_tokens_details: { cached_tokens: 1 },
  output_tokens: 10,
  output_tokens_details: { reasoning_tokens: 2 },
  total_tokens: 30,
};
function incompleteResponse() {
  // The charged response shape seen at the output limit can be unparseable.
  return {
    id: "synthetic-incomplete",
    status: "incomplete",
    incomplete_details: { reason: "max_output_tokens" },
    output: [{ type: "message", role: "assistant" }],
    usage: truncatedUsage,
  };
}
function completedResponse(text = '{"status":"ok"}') {
  return {
    id: "synthetic-completed",
    status: "completed",
    output_text: text,
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
    usage: repairUsage,
  };
}
function provider(create: ReturnType<typeof vi.fn>) {
  return new OpenAIModelProvider({
    model: "synthetic-primary-model",
    reviewModel: "synthetic-review-model",
    client: { responses: { create } } as unknown as OpenAI,
    timeoutMs: 90_000,
  });
}

describe("raw response accounting before structured output parsing", () => {
  it("retains charged incomplete-response usage and stops after one repair", async () => {
    const create = vi.fn().mockResolvedValue(incompleteResponse());
    const result = await provider(create).generate(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Incomplete output must fail closed.");
    expect(result.error).toMatchObject({
      code: "MALFORMED_OUTPUT",
      retryable: false,
    });
    expect(result.usage).toMatchObject({
      outcome: "Failure",
      retryCount: 1,
      inputTokens: 20_908,
      cachedInputTokens: 4_608,
      outputTokens: 24_000,
      totalTokens: 44_908,
      reasoningTokens: null,
    });
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      max_output_tokens: 30_000,
      store: false,
      text: { format: { type: "json_schema", strict: true } },
    });
    expect(create.mock.calls[0]?.[1]).toEqual({
      timeout: 90_000,
      maxRetries: 0,
    });
    expect(create.mock.calls[1]?.[0].instructions).toContain(
      "previous response was malformed",
    );
    expect(result.error.message).not.toContain(request.input);
  });

  it("includes incomplete attempt charges when one canonical repair succeeds", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(incompleteResponse())
      .mockResolvedValueOnce(completedResponse());
    const result = await provider(create).generate(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(true);
    if (!result.ok)
      throw new Error("Valid repair should satisfy the canonical contract.");
    expect(result.data).toEqual({ status: "ok" });
    expect(result.responseId).toBe("synthetic-completed");
    expect(result.usage).toMatchObject({
      retryCount: 1,
      inputTokens: 10_474,
      cachedInputTokens: 2_305,
      outputTokens: 12_010,
      totalTokens: 22_484,
      reasoningTokens: 2,
    });
  });

  it("retains usage when the real SDK parser rejects completed JSON", async () => {
    const create = vi
      .fn()
      .mockResolvedValue(completedResponse('{"privateSyntheticValue":'));
    const result = await provider(create).generate(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (result.ok)
      throw new Error("Malformed JSON must not become canonical data.");
    expect(result.error.code).toBe("MALFORMED_OUTPUT");
    expect(result.usage).toMatchObject({
      retryCount: 1,
      inputTokens: 40,
      cachedInputTokens: 2,
      outputTokens: 20,
      totalTokens: 60,
    });
    expect(JSON.stringify(result)).not.toContain("privateSyntheticValue");
  });

  it("classifies malformed completed response shapes safely and retains their usage", async () => {
    const create = vi
      .fn()
      .mockResolvedValue({
        ...incompleteResponse(),
        status: "completed",
        incomplete_details: null,
      });
    const result = await provider(create).generate(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Malformed SDK content must fail closed.");
    expect(result.error.code).toBe("MALFORMED_OUTPUT");
    expect(result.usage.totalTokens).toBe(44_908);
    expect(result.error.message).not.toContain("TypeError");
  });

  it("keeps known first-attempt charges when the repair times out", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(incompleteResponse())
      .mockRejectedValueOnce(
        new Error("Request timed out; private source detail"),
      );
    const result = await provider(create).generate(request);
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (result.ok)
      throw new Error("A timed-out repair cannot produce a document.");
    expect(result.error.code).toBe("TIMEOUT");
    expect(result.usage).toMatchObject({
      retryCount: 1,
      inputTokens: 10_454,
      outputTokens: 12_000,
      totalTokens: 22_454,
    });
    expect(JSON.stringify(result)).not.toContain("private source detail");
  });

  it("isolates simultaneous calls and never modifies a shared provided client", async () => {
    let resolveFirst!: (value: unknown) => void;
    let resolveSecond!: (value: unknown) => void;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    const create = vi.fn((payload: { input: string }) =>
      payload.input === "first" ? first : second,
    );
    const parse = vi.fn();
    const responses = { create, parse };
    const shared = { responses } as unknown as OpenAI;
    const model = new OpenAIModelProvider({
      model: "synthetic-model",
      client: shared,
    });
    const pendingFirst = model.generate({
      ...request,
      projectId: "synthetic-first",
      input: "first",
    });
    const pendingSecond = model.generate({
      ...request,
      projectId: "synthetic-second",
      input: "second",
    });
    resolveSecond({ ...completedResponse(), usage: truncatedUsage });
    resolveFirst(completedResponse());
    const [a, b] = await Promise.all([pendingFirst, pendingSecond]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(a.usage.totalTokens).toBe(30);
    expect(b.usage.totalTokens).toBe(22_454);
    expect(a.usage.projectId).toBe("synthetic-first");
    expect(b.usage.projectId).toBe("synthetic-second");
    expect(a.usage.callId).not.toBe(b.usage.callId);
    expect(shared.responses).toBe(responses);
    expect(shared.responses.create).toBe(create);
    expect(shared.responses.parse).toBe(parse);
    expect(parse).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(2);
  });
});
