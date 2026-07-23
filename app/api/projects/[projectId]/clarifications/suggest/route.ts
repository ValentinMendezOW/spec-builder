import { OpenAIModelProvider } from "@/lib/ai";
import { artifactLabel } from "@/lib/product-scope";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import { z } from "zod";

const RequestSchema = z
  .object({ questionId: z.string().trim().min(1).max(160) })
  .strict();

const SuggestionSchema = z
  .object({
    suggestion: z.string().trim().min(20).max(4_000),
    basis: z.enum(["Source-backed", "Proposed assumption"]),
    rationale: z.string().trim().min(10).max(600),
  })
  .strict();

type Context = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { projectId } = await context.params;
    const { questionId } = RequestSchema.parse(await request.json());
    const project = await getProject(projectId);
    const question = project.clarificationQuestions.find(
      (candidate) => candidate.questionId === questionId,
    );
    if (!question) {
      throw Object.assign(
        new Error("The clarification question was not found."),
        {
          code: "NOT_FOUND",
        },
      );
    }

    if (project.metadata.demoMode) {
      const lifecycleQuestion = /retention|lifecycle/i.test(
        `${question.questionId} ${question.question}`,
      );
      return ok(
        {
          suggestion: lifecycleQuestion
            ? "Use the documented 30-day reuse window and 24-hour post-decision working-copy deletion rule as the pilot position, pending final confirmation of the reuse-window trigger by the accountable data owner."
            : "Use the sourced pilot targets: dossier create or retrieve P95 at or below 1.2 seconds, upload start P95 at or below 1.5 seconds, 99.9 percent monthly API availability, and 35 requests per second sustained load.",
          basis: lifecycleQuestion ? "Proposed assumption" : "Source-backed",
          rationale: lifecycleQuestion
            ? "The sources define the boundaries but leave the exact reuse-window trigger for human confirmation."
            : "The architecture and controls source provides these measurable pilot service targets.",
          model: "demo-intake-agent",
          latencyMs: 0,
          totalTokens: 0,
        },
        id,
      );
    }

    const sourceContext = project.sources
      .filter((source) => source.included)
      .flatMap((source) =>
        source.chunks.slice(0, 4).map((chunk) => ({
          document: source.filename,
          authority: source.authority,
          section: chunk.sectionHeading,
          text: chunk.text.slice(0, 1_500),
        })),
      )
      .slice(0, 12);
    const previousAnswers = project.clarificationAnswers.map((answer) => ({
      questionId: answer.questionId,
      disposition: answer.disposition,
      response: answer.response,
    }));
    const provider = OpenAIModelProvider.fromEnv();
    const result = await provider.generate({
      projectId: project.metadata.projectId,
      runId: project.workflowRuns.at(-1)?.runId ?? "run-clarification",
      workflowStep: "readiness",
      promptVersion: "clarification-suggestion-v1",
      systemPrompt: `You are the ${artifactLabel} intake agent. Draft one specific, decision-ready answer to the clarification question using only the supplied project sources and prior human answers. Set basis to Source-backed only when the sources directly support the full answer; otherwise set it to Proposed assumption and make the unsupported detail explicit pending accountable-owner confirmation. Do not invent regulation, policy, metrics, or approvals. Use concise professional prose and never use em dashes. Return only the requested structured fields.`,
      input: JSON.stringify({
        project: {
          name: project.metadata.name,
          product: project.metadata.product,
          businessDomain: project.metadata.businessDomain,
          targetAudience: project.metadata.targetAudience,
          riskClassification: project.metadata.riskClassification,
        },
        question,
        previousAnswers,
        sourceContext,
      }),
      schemaName: "clarification_answer_suggestion",
      schema: SuggestionSchema,
      maxOutputTokens: 700,
    });
    if (!result.ok) {
      throw Object.assign(new Error(result.error.message), {
        code: "EXTERNAL_SERVICE_ERROR",
      });
    }

    return ok(
      {
        ...result.data,
        model: result.usage.model,
        latencyMs: result.usage.latencyMs,
        totalTokens: result.usage.totalTokens,
      },
      id,
    );
  } catch (error) {
    return routeError(error, id);
  }
}
