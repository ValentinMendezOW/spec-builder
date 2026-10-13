import type { ModelWorkflowStep } from "./provider";
import { downstreamDeliveryEnabled } from "@/lib/product-scope";

export const PROMPT_FILES: Record<ModelWorkflowStep, string> = {
  readiness: "prompts/readiness-v4.md",
  authoring: downstreamDeliveryEnabled
    ? "prompts/prd-authoring-evidence-v2.md"
    : "prompts/brd-authoring-evidence-v4.md",
  review: downstreamDeliveryEnabled
    ? "prompts/independent-review-v1.md"
    : "prompts/brd-independent-review-v3.md",
  revision: downstreamDeliveryEnabled
    ? "prompts/targeted-revision-evidence-v2.md"
    : "prompts/brd-targeted-revision-evidence-v2.md",
  jira: "prompts/jira-backlog-v1.md",
};

export const CONFIG_FILES = {
  brdTemplate: "config/templates/brd-standard-v1.json",
  prdTemplate: "config/templates/prd-standard-v1.json",
  bankingWebProfile:
    "config/technology-profiles/generic-banking-web-application-v1.json",
  apiMicroserviceProfile:
    "config/technology-profiles/generic-api-and-microservice-v1.json",
  jiraFieldMapping: "config/jira/jira-field-mapping-example.json",
  modelPricing: "config/model-pricing/model-pricing-v1.json",
} as const;
