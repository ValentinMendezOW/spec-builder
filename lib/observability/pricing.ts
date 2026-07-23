import { z } from "zod";
import type { ModelUsage } from "@/lib/schemas";

export const ModelPricingSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    model: z.string().trim().min(1),
    currency: z.string().trim().length(3),
    effectiveDate: z.string().date(),
    inputPricePerMillion: z.number().nonnegative(),
    cachedInputPricePerMillion: z.number().nonnegative(),
    outputPricePerMillion: z.number().nonnegative(),
    reasoningPriceTreatment: z.enum([
      "Included in output",
      "Separate",
      "No charge",
    ]),
    reasoningPricePerMillion: z.number().nonnegative().nullable(),
    sourceNote: z.string().trim().min(1),
  })
  .strict();

export type ModelPricing = z.infer<typeof ModelPricingSchema>;

const perMillion = (tokens: number, price: number) =>
  (tokens * price) / 1_000_000;

export function calculateUsageCost(
  usage: ModelUsage,
  pricing: ModelPricing,
): number {
  if (usage.model !== pricing.model)
    throw new Error(
      `Pricing for ${pricing.model} cannot be applied to ${usage.model}.`,
    );
  const cachedTokens = Math.min(
    usage.cachedInputTokens ?? 0,
    usage.inputTokens,
  );
  const uncachedTokens = usage.inputTokens - cachedTokens;
  const reasoningTokens = Math.min(
    usage.reasoningTokens ?? 0,
    usage.outputTokens,
  );
  const billableOutputTokens =
    pricing.reasoningPriceTreatment === "Included in output"
      ? usage.outputTokens
      : usage.outputTokens - reasoningTokens;
  const reasoningCost =
    pricing.reasoningPriceTreatment === "Separate"
      ? perMillion(
          reasoningTokens,
          pricing.reasoningPricePerMillion ?? pricing.outputPricePerMillion,
        )
      : 0;
  return (
    perMillion(uncachedTokens, pricing.inputPricePerMillion) +
    perMillion(cachedTokens, pricing.cachedInputPricePerMillion) +
    perMillion(billableOutputTokens, pricing.outputPricePerMillion) +
    reasoningCost
  );
}

export function applyUsagePricing(
  usage: ModelUsage,
  pricing: ModelPricing,
): ModelUsage {
  return {
    ...usage,
    estimatedCost: calculateUsageCost(usage, pricing),
    currency: pricing.currency,
  };
}

export type UsageSummary = {
  totalTokens: number;
  totalEstimatedCost: number | null;
  currency: string | null;
  averageLatencyMs: number;
  successfulCalls: number;
  failedCalls: number;
  simulated: boolean;
};

export function summarizeUsage(usages: readonly ModelUsage[]): UsageSummary {
  const costs = usages
    .map((usage) => usage.estimatedCost)
    .filter((cost): cost is number => cost !== null);
  const currencies = new Set(
    usages
      .map((usage) => usage.currency)
      .filter((currency): currency is string => currency !== null),
  );
  return {
    totalTokens: usages.reduce((total, usage) => total + usage.totalTokens, 0),
    totalEstimatedCost:
      costs.length === usages.length
        ? costs.reduce((total, cost) => total + cost, 0)
        : null,
    currency: currencies.size === 1 ? ([...currencies][0] ?? null) : null,
    averageLatencyMs: usages.length
      ? Math.round(
          usages.reduce((total, usage) => total + usage.latencyMs, 0) /
            usages.length,
        )
      : 0,
    successfulCalls: usages.filter((usage) => usage.outcome === "Success")
      .length,
    failedCalls: usages.filter((usage) => usage.outcome === "Failure").length,
    simulated: usages.length > 0 && usages.every((usage) => usage.simulated),
  };
}
