import { prisma } from "@/lib/db/client";
import { correlationId, fail, ok } from "@/lib/api/http";

export async function GET(request: Request) {
  const id = correlationId(request);
  const commit = process.env.RENDER_GIT_COMMIT;
  try {
    await prisma.$queryRaw`SELECT 1`;
    return ok(
      {
        status: "ok",
        mode: process.env.DEMO_MODE === "false" ? "live" : "demo",
        jiraWriteEnabled: process.env.JIRA_WRITE_ENABLED === "true",
        commit: commit && /^[a-f0-9]{40}$/i.test(commit) ? commit : null,
      },
      id,
    );
  } catch {
    return fail(
      {
        code: "DATABASE_UNAVAILABLE",
        message: "The database health check failed.",
      },
      id,
      503,
    );
  }
}
