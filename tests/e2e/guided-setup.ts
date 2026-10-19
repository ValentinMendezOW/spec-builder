import { expect, type Page } from "@playwright/test";

/** Written setup context only; actual discovery answers and approval remain separate. */
export async function completeGuidedSetup(page: Page, projectName: string) {
  const setup = page.getByTestId("project-setup-screen");
  await expect(setup.locator('[name="projectName"]')).toBeEnabled();
  await setup.locator('[name="projectName"]').fill(projectName);
  await setup.locator('[name="product"]').fill("Alta Digital PyME");
  await setup.locator('[name="businessDomain"]').fill("Digital onboarding");
  await setup
    .locator('[name="businessProblem"]')
    .fill(
      "Applicants repeat uploads across mobile and web onboarding, causing avoidable delays.",
    );
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .locator('[name="outcomes"]')
    .fill(
      "Reduce repeated uploads and make exception ownership traceable. Confirm the target with the product owner.",
    );
  await setup
    .locator('[name="targetAudience"]')
    .fill("PyME applicants\nOperations reviewers");
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .locator('[name="inScope"]')
    .fill(
      "Mobile and Web PyME onboarding, document validation, and operations exceptions.",
    );
  await setup
    .locator('[name="outOfScope"]')
    .fill(
      "Branch-assisted handoff remains a separately documented release decision.",
    );
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup.locator('[name="businessOwner"]').fill("Business Sponsor");
  await setup.locator('[name="productOwner"]').fill("Product Owner");
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup
    .locator('[name="sourcePlan"]')
    .fill(
      "Review the demo product brief and request accountable stakeholder decisions.",
    );
  await setup.getByRole("button", { name: "Continue", exact: true }).click();
  await setup.locator('[name="qualityReviewer"]').fill("Domain SME");
  await setup
    .locator('[name="qualityGuide"]')
    .fill(
      "Scope clarity, source-backed requirements, controls, and accountable owners.",
    );
  await expect(setup.getByTestId("save-project-setup")).toBeEnabled();
}
