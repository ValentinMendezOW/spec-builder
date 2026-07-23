import type { z } from "zod";
import type { ModelUsage } from "@/lib/schemas";

export type ModelWorkflowStep =
  | "readiness"
  | "authoring"
  | "review"
  | "revision"
  | "jira";

export type ModelRequest<T> = {
  projectId: string;
  runId: string;
  workflowStep: ModelWorkflowStep;
  promptVersion: string;
  systemPrompt: string;
  input: string;
  schemaName: string;
  schema: z.ZodType<T>;
  maxOutputTokens?: number;
};

export type ModelProviderErrorCode =
  | "CONFIGURATION_ERROR"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "MALFORMED_OUTPUT";

export type ModelCallSuccess<T> = {
  ok: true;
  data: T;
  responseId: string;
  usage: ModelUsage;
};

export type ModelCallFailure = {
  ok: false;
  error: {
    code: ModelProviderErrorCode;
    message: string;
    retryable: boolean;
  };
  usage: ModelUsage;
};

export type ModelCallResult<T> = ModelCallSuccess<T> | ModelCallFailure;

export interface ModelProvider {
  readonly name: string;
  generate<T>(request: ModelRequest<T>): Promise<ModelCallResult<T>>;
}

export function normalizeGeneratedPunctuation(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(/\s*\u2014\s*/g, ": ").replace(/\s*\u2013\s*/g, "-");
  }
  if (Array.isArray(value)) return value.map(normalizeGeneratedPunctuation);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        normalizeGeneratedPunctuation(item),
      ]),
    );
  }
  return value;
}

export function failedUsage(
  request: Pick<
    ModelRequest<unknown>,
    "projectId" | "runId" | "workflowStep" | "promptVersion"
  >,
  model: string,
  callId: string,
  startedAt: string,
  latencyMs: number,
  retryCount: number,
  simulated: boolean,
): ModelUsage {
  return {
    usageId: `usage-${callId}`,
    callId,
    projectId: request.projectId,
    runId: request.runId,
    workflowStep: request.workflowStep,
    model,
    promptVersion: request.promptVersion,
    startedAt,
    latencyMs,
    inputTokens: 0,
    cachedInputTokens: null,
    outputTokens: 0,
    reasoningTokens: null,
    totalTokens: 0,
    retryCount,
    outcome: "Failure",
    simulated,
    estimatedCost: null,
    currency: null,
  };
}
