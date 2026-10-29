import { readTranslationBody } from "@/lib/api/display-translation-body";
import {
  assertTrustedJsonMutation,
  correlationId,
  fail,
  ok,
  routeError,
} from "@/lib/api/http";
import { getProject } from "@/lib/db/projects";
import { translateAgentDisplay } from "@/lib/ai/display-translation";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const data = await readTranslationBody(request);
    const project = await getProject((await params).projectId);
    const result = ok(await translateAgentDisplay(project, data), id);
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const status: Record<string, number> = {
      TRANSLATION_STALE: 409,
      TRANSLATION_TEXT_UNAVAILABLE: 404,
      TRANSLATION_DEMO_UNAVAILABLE: 422,
      TRANSLATION_INVALID: 502,
      TRANSLATION_FAILED: 502,
    };
    if (status[code]) return fail({ code, message: code }, id, status[code]);
    return routeError(error, id);
  }
}
