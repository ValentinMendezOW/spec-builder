import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import {
  getOnboardingDraft,
  saveOnboardingDraft,
} from "@/lib/db/onboarding-drafts";

type Context = { params: Promise<{ draftId: string }> };

async function readDraftPayload(request: Request): Promise<unknown> {
  const limit = 64_000;
  const tooLarge = () =>
    Object.assign(new Error("The intake draft is too large."), {
      code: "FILE_TOO_LARGE",
    });
  const announcedLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(announcedLength) && announcedLength > limit)
    throw tooLarge();
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw tooLarge();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw Object.assign(new Error("The intake draft must be valid JSON."), {
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  }
}

export async function GET(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    const { draftId } = await context.params;
    const response = ok(await getOnboardingDraft(draftId), id);
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch (error) {
    return routeError(error, id);
  }
}

export async function PUT(request: Request, context: Context) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { draftId } = await context.params;
    const response = ok(
      await saveOnboardingDraft(draftId, await readDraftPayload(request)),
      id,
    );
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch (error) {
    return routeError(error, id);
  }
}
