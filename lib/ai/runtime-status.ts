/** Public capabilities only; never expose credentials or endpoint details. */
export function modelRuntimeStatus(
  env: Partial<Record<string, string>> = process.env,
) {
  return {
    demoShortcutsEnabled: env.DEMO_MODE === "true",
    liveModelMissingKey:
      env.DEMO_MODE === "false" && !env.OPENAI_API_KEY?.trim(),
  };
}
