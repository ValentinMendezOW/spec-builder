import { z } from "zod";
import { OpenAIModelProvider } from "../lib/ai/openai-model-provider";

async function main(): Promise<void> {
  const result = await OpenAIModelProvider.fromEnv().generate({
    projectId: "synthetic-smoke",
    runId: "run-synthetic-smoke",
    workflowStep: "readiness",
    promptVersion: "connection-smoke-v1",
    systemPrompt:
      'This is a connection test. Return only an object whose status is "ok".',
    input: "Confirm that structured Responses API output is available.",
    schemaName: "connection_smoke",
    schema: z.object({ status: z.literal("ok") }).strict(),
    maxOutputTokens: 256,
  });

  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }

  console.log(
    JSON.stringify({
      status: result.data.status,
      model: result.usage.model,
      simulated: result.usage.simulated,
      totalTokens: result.usage.totalTokens,
      latencyMs: result.usage.latencyMs,
    }),
  );
}

void main();
