import { randomUUID } from "node:crypto";
import OpenAI from "openai";
import { structuredOutputFormat } from "@/lib/ai/structured-output-format";
import { parseResponse } from "openai/lib/ResponsesParser";
import { ZodError } from "zod";
import { UNTRUSTED_SOURCE_POLICY } from "@/lib/security";
import type { ModelUsage } from "@/lib/schemas";
import {
  failedUsage,
  normalizeGeneratedPunctuation,
  type ModelCallFailure,
  type ModelCallResult,
  type ModelProvider,
  type ModelProviderErrorCode,
  type ModelRequest,
} from "./provider";

export type OpenAIModelProviderOptions = {
  apiKey?: string;
  model: string;
  reviewModel?: string;
  timeoutMs?: number;
  client?: OpenAI;
  now?: () => Date;
};

type SafeProviderEvent = {
  callId: string;
  workflowStep: string;
  model: string;
  promptVersion: string;
  outcome: "Success" | "Failure";
  latencyMs: number;
  retryCount: number;
};

export class OpenAIModelProvider implements ModelProvider {
  readonly name = "OpenAIModelProvider";
  readonly #apiKey?: string;
  readonly #model: string;
  readonly #reviewModel: string;
  readonly #timeoutMs: number;
  readonly #providedClient?: OpenAI;
  readonly #now: () => Date;
  constructor(options: OpenAIModelProviderOptions) {
    if (typeof window !== "undefined") {
      throw new Error("OpenAIModelProvider is server-only.");
    }
    this.#apiKey = options.apiKey;
    this.#model = options.model;
    this.#reviewModel = options.reviewModel ?? options.model;
    this.#timeoutMs = options.timeoutMs ?? 60_000;
    this.#providedClient = options.client;
    this.#now = options.now ?? (() => new Date());
    if (!this.#model.trim())
      throw new Error("An OpenAI model must be configured.");
    if (
      !Number.isInteger(this.#timeoutMs) ||
      this.#timeoutMs < 1_000 ||
      this.#timeoutMs > 300_000
    ) {
      throw new RangeError(
        "OpenAI timeout must be between 1,000 and 300,000 milliseconds.",
      );
    }
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): OpenAIModelProvider {
    return new OpenAIModelProvider({
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL ?? "gpt-5-mini",
      reviewModel: env.OPENAI_REVIEW_MODEL ?? env.OPENAI_MODEL ?? "gpt-5-mini",
      timeoutMs: env.MODEL_TIMEOUT_MS
        ? Number(env.MODEL_TIMEOUT_MS)
        : env.OPENAI_TIMEOUT_MS
          ? Number(env.OPENAI_TIMEOUT_MS)
          : 60_000,
    });
  }

  async generate<T>(request: ModelRequest<T>): Promise<ModelCallResult<T>> {
    const callId = `openai-${request.workflowStep}-${randomUUID()}`;
    const started = this.#now();
    const startedAt = started.toISOString();
    const model = ["review", "revision"].includes(request.workflowStep)
      ? this.#reviewModel
      : this.#model;
    if (!this.#apiKey && !this.#providedClient) {
      return this.#failure(
        request,
        model,
        callId,
        startedAt,
        started,
        0,
        "CONFIGURATION_ERROR",
        "Live model mode requires a server-side OPENAI_API_KEY.",
        false,
      );
    }

    const format = structuredOutputFormat(request.schema, request.schemaName);
    const client =
      this.#providedClient ??
      new OpenAI({
        apiKey: this.#apiKey,
        timeout: this.#timeoutMs,
        maxRetries: 0,
      });
    let retryCount = 0;
    let inputTokens = 0;
    let cachedInputTokens: number | null = null;
    let outputTokens = 0;
    let reasoningTokens: number | null = null;
    let totalTokens = 0;

    while (retryCount <= 1) {
      try {
        const parameters = {
          model,
          instructions: `${request.systemPrompt}\n\n${UNTRUSTED_SOURCE_POLICY}${retryCount ? "\nThe previous response was malformed. Return only data satisfying the schema." : ""}`,
          input: request.input,
          text: { format },
          max_output_tokens: request.maxOutputTokens,
          store: false,
          metadata: {
            project_id: request.projectId.slice(0, 64),
            run_id: request.runId.slice(0, 64),
            prompt_version: request.promptVersion.slice(0, 64),
          },
        };
        // Record charged usage before SDK parsing can reject incomplete or malformed output.
        // Each call uses local response data; a caller-provided client is never modified.
        const response = await client.responses.create(parameters, {
          timeout: this.#timeoutMs,
          maxRetries: 0,
        });
        if (response.usage) {
          inputTokens += response.usage.input_tokens;
          const cached = (
            response.usage.input_tokens_details as
              | { cached_tokens?: number }
              | undefined
          )?.cached_tokens;
          if (typeof cached === "number") {
            cachedInputTokens = (cachedInputTokens ?? 0) + cached;
          }
          outputTokens += response.usage.output_tokens;
          const reasoning = (
            response.usage.output_tokens_details as
              | { reasoning_tokens?: number }
              | undefined
          )?.reasoning_tokens;
          if (typeof reasoning === "number") {
            reasoningTokens = (reasoningTokens ?? 0) + reasoning;
          }
          totalTokens += response.usage.total_tokens;
        }
        if (response.status && response.status !== "completed") {
          throw new SyntaxError(
            "The provider returned an incomplete structured response.",
          );
        }
        let output: unknown;
        try {
          output = parseResponse(response, parameters).output_parsed;
        } catch {
          throw new SyntaxError(
            "The provider response could not be parsed as structured output.",
          );
        }
        const parsed = request.schema.safeParse(
          normalizeGeneratedPunctuation(output),
        );
        if (!parsed.success) {
          if (retryCount === 0) {
            retryCount += 1;
            continue;
          }
          return this.#failure(
            request,
            model,
            callId,
            startedAt,
            started,
            retryCount,
            "MALFORMED_OUTPUT",
            "The model returned malformed structured output after one repair attempt.",
            false,
            {
              inputTokens,
              cachedInputTokens,
              outputTokens,
              reasoningTokens,
              totalTokens,
            },
          );
        }

        const latencyMs = Math.max(
          0,
          this.#now().getTime() - started.getTime(),
        );
        const usage: ModelUsage = {
          usageId: `usage-${callId}`,
          callId,
          projectId: request.projectId,
          runId: request.runId,
          workflowStep: request.workflowStep,
          model,
          promptVersion: request.promptVersion,
          startedAt,
          latencyMs,
          inputTokens,
          cachedInputTokens,
          outputTokens,
          reasoningTokens,
          totalTokens,
          retryCount,
          outcome: "Success",
          simulated: false,
          estimatedCost: null,
          currency: null,
        };
        this.#safeEvent({
          callId,
          workflowStep: request.workflowStep,
          model,
          promptVersion: request.promptVersion,
          outcome: "Success",
          latencyMs,
          retryCount,
        });
        return { ok: true, data: parsed.data, responseId: response.id, usage };
      } catch (error) {
        const malformed =
          error instanceof ZodError ||
          error instanceof SyntaxError ||
          (error instanceof Error &&
            /parse|schema|structured/i.test(error.name));
        if (malformed && retryCount === 0) {
          retryCount += 1;
          continue;
        }
        const timeout =
          error instanceof Error &&
          (error.name === "AbortError" || /timed? ?out/i.test(error.message));
        return this.#failure(
          request,
          model,
          callId,
          startedAt,
          started,
          retryCount,
          malformed
            ? "MALFORMED_OUTPUT"
            : timeout
              ? "TIMEOUT"
              : "PROVIDER_ERROR",
          malformed
            ? "The model returned malformed structured output after one repair attempt."
            : timeout
              ? "The model request exceeded its configured timeout."
              : "The model provider request failed; source content and provider details were not exposed.",
          timeout,
          {
            inputTokens,
            cachedInputTokens,
            outputTokens,
            reasoningTokens,
            totalTokens,
          },
        );
      }
    }

    return this.#failure(
      request,
      model,
      callId,
      startedAt,
      started,
      1,
      "MALFORMED_OUTPUT",
      "The model returned malformed structured output.",
      false,
    );
  }

  #failure<T>(
    request: ModelRequest<T>,
    model: string,
    callId: string,
    startedAt: string,
    started: Date,
    retryCount: number,
    code: ModelProviderErrorCode,
    message: string,
    retryable: boolean,
    tokens?: {
      inputTokens: number;
      cachedInputTokens: number | null;
      outputTokens: number;
      reasoningTokens: number | null;
      totalTokens: number;
    },
  ): ModelCallFailure {
    const latencyMs = Math.max(0, this.#now().getTime() - started.getTime());
    const usage = failedUsage(
      request,
      model,
      callId,
      startedAt,
      latencyMs,
      retryCount,
      false,
    );
    if (tokens) {
      usage.inputTokens = tokens.inputTokens;
      usage.cachedInputTokens = tokens.cachedInputTokens;
      usage.outputTokens = tokens.outputTokens;
      usage.reasoningTokens = tokens.reasoningTokens;
      usage.totalTokens = tokens.totalTokens;
    }
    this.#safeEvent({
      callId,
      workflowStep: request.workflowStep,
      model,
      promptVersion: request.promptVersion,
      outcome: "Failure",
      latencyMs,
      retryCount,
    });
    return { ok: false, error: { code, message, retryable }, usage };
  }

  #safeEvent(event: SafeProviderEvent): void {
    // Intentionally metadata-only. Applications may persist the returned ModelUsage;
    // raw prompts, model output, API keys, and source text are never logged here.
    void event;
  }
}
