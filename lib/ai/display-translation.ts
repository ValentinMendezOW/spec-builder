import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  DisplayTranslationRequestSchema,
  DisplayTranslationSchema,
  TranslationResultSchema,
  type DisplayTranslationLocator,
} from "@/lib/schemas/display-translation";
import { demoAgentTranslation } from "@/lib/i18n/agent-translation-demo";
import {
  displayTranslationPrompt,
  displayTranslationPromptVersion,
  verifyDisplayTranslation,
} from "@/lib/ai/display-translation-policy";

export function translationHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
function translationError(code: string, status = 422): never {
  throw Object.assign(new Error(code), { status, code });
}
async function archiveTranslation(record: unknown): Promise<void> {
  const absoluteDatabase = process.env.DATABASE_URL?.startsWith("file:/")
    ? process.env.DATABASE_URL.slice(5)
    : null;
  const runtimeRoot =
    process.env.RUNTIME_DIR ||
    (absoluteDatabase
      ? path.join(path.dirname(absoluteDatabase), ".runtime")
      : ".runtime");
  const dir = path.resolve(
    /* turbopackIgnore: true */ process.cwd(),
    runtimeRoot,
    "display-translations",
  );
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(
    path.join(dir, randomUUID() + ".json"),
    JSON.stringify(record),
    { flag: "wx", mode: 0o600 },
  );
}
import type { CanonicalProject } from "@/lib/schemas";
import { OpenAIModelProvider } from "@/lib/ai/openai-model-provider";
import type { ModelProvider } from "@/lib/ai/provider";
export function agentTranslationText(
  project: CanonicalProject,
  locator: DisplayTranslationLocator,
): string {
  let text: string | undefined;
  switch (locator.kind) {
    case "question": {
      const entry = project.clarificationQuestions.find(
        (x) => x.questionId === locator.id,
      );
      text = entry?.[locator.field];
      break;
    }
    case "blocker":
      text = project.intakeBlockers.find(
        (x) => x.blockerId === locator.id,
      )?.description;
      break;
    case "finding": {
      const entry = project.reviewFindings.find(
        (x) => x.findingId === locator.id && x.source === "Model review",
      );
      text = entry?.[locator.field];
      break;
    }
    case "readiness":
      if (project.readiness?.analysisId === locator.id)
        text = project.readiness[locator.field][locator.index];
      break;
  }
  if (!text || text.length > 6000)
    translationError("TRANSLATION_TEXT_UNAVAILABLE", 404);
  return text;
}
export async function translateAgentDisplay(
  project: CanonicalProject,
  raw: unknown,
  provider?: ModelProvider,
) {
  const input = DisplayTranslationRequestSchema.parse(raw);
  const originalText = agentTranslationText(project, input.locator);
  const originalHash = translationHash(originalText);
  if (input.expectedHash !== originalHash)
    translationError("TRANSLATION_STALE", 409);
  const selectedMode = project.metadata.demoMode ? "demo" : "live";
  let text: string;
  let model = "offline-curated-translation";
  let provenance: unknown = null;
  let prompt = displayTranslationPrompt;
  if (selectedMode === "demo") {
    const translated = demoAgentTranslation(originalText, input.targetLanguage);
    if (!translated) translationError("TRANSLATION_DEMO_UNAVAILABLE");
    text = translated;
  } else {
    prompt = await readFile(
      path.join(process.cwd(), "prompts/display-translation-v1.md"),
      "utf8",
    );
    const generated = await (
      provider ?? OpenAIModelProvider.fromEnv()
    ).generate({
      projectId: project.metadata.projectId,
      runId: project.workflowRuns.at(-1)!.runId,
      workflowStep: "readiness",
      promptVersion: displayTranslationPromptVersion,
      systemPrompt: prompt,
      input: JSON.stringify({
        text: originalText,
        targetLanguage: input.targetLanguage,
      }),
      schemaName: "display_translation_v1",
      schema: TranslationResultSchema.extend({
        targetLanguage: z.literal(input.targetLanguage),
      }),
      maxOutputTokens: 3500,
    });
    if (!generated.ok) translationError("TRANSLATION_FAILED", 502);
    text = TranslationResultSchema.extend({
      targetLanguage: z.literal(input.targetLanguage),
    }).parse(generated.data).text;
    model = generated.usage.model;
    provenance = generated.usage;
  }
  verifyDisplayTranslation(originalText, text);
  const result = DisplayTranslationSchema.parse({
    text,
    targetLanguage: input.targetLanguage,
    originalText,
    originalHash,
    model,
    mode: selectedMode,
    generatedAt: new Date().toISOString(),
  });
  await archiveTranslation({
    projectId: project.metadata.projectId,
    locator: input.locator,
    promptVersion: displayTranslationPromptVersion,
    prompt,
    result,
    provenance,
  });
  return result;
}
