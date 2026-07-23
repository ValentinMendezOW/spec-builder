import { prisma } from "@/lib/db/client";
import { correlationId, fail, ok } from "@/lib/api/http";

export async function GET(request: Request) {
  const id = correlationId(request);
  try {
    await prisma.$queryRaw`SELECT 1`;
    return ok(
      {
        status: "ok",
        mode: process.env.DEMO_MODE === "false" ? "live" : "demo",
        jiraWriteEnabled: process.env.JIRA_WRITE_ENABLED === "true",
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
