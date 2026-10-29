import { z } from "zod";
/** Bound the stream before allocating a JSON payload; input never contains source text. */
export async function readTranslationBody(request: Request): Promise<unknown> {
  const limit = 2000;
  const tooLarge = () =>
    Object.assign(new Error("Translation request too large."), {
      status: 413,
      code: "FILE_TOO_LARGE",
    });
  const announced = Number(request.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > limit) throw tooLarge();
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
    throw new z.ZodError([]);
  }
}
