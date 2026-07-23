import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function databaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".env")) return undefined;
  return readFileSync(".env", "utf8").match(
    /^DATABASE_URL=["']?([^"'\r\n]+)["']?/m,
  )?.[1];
}

const url = databaseUrl();
if (url?.startsWith("file:")) {
  const configured = url.slice(5);
  const databasePath = path.resolve("prisma", configured);
  if (!existsSync(databasePath)) writeFileSync(databasePath, "");
}
