import { z } from "zod";
import {
  assertTrustedJsonMutation,
  correlationId,
  ok,
  routeError,
} from "@/lib/api/http";
import { publicProject } from "@/lib/api/project-service";
import { persistProjectSnapshot } from "@/lib/db/projects";
import { createPreparedBrdExample } from "@/lib/workflow/prepared-brd-example";

const RequestSchema = z.object({ language: z.enum(["en", "es"]) }).strict();
export async function POST(request: Request) {
  const id = correlationId(request);
  try {
    assertTrustedJsonMutation(request);
    const { language } = RequestSchema.parse(await request.json());
    const project = createPreparedBrdExample(language, { correlationId: id });
    return ok(publicProject(await persistProjectSnapshot(project)), id, 201);
  } catch (error) {
    return routeError(error, id);
  }
}
