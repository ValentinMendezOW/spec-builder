import { createDemoStarterProject } from "../fixtures/demo-project";
import { persistProjectSnapshot } from "../lib/db/projects";
import { prisma } from "../lib/db/client";

async function main(): Promise<void> {
  await persistProjectSnapshot(createDemoStarterProject(), "demo");
  console.log("Seeded project: Alta Digital PyME: Expediente Único");
}

main().finally(async () => prisma.$disconnect());
