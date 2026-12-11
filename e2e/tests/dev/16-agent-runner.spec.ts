import { expect, test } from "@playwright/test";
import { authFile } from "../support";

// Migrations on the host through the agent (static-demo uses runner: agent, see deploy/agent.dev.yaml).
test.use({ storageState: authFile("bob") });

test("a migration runs on the host and keeps its output", async ({ page }) => {
  await page.goto("/apps/static-demo/staging/runs");
  await expect(page.getByText("runs on the host through its agent")).toBeVisible();
  const answer = page.waitForResponse((r) => /\/actions\/migrate$/.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: "Run migrations" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start run" }).click();
  const body = (await (await answer).json()) as { run: { id: string; runner: string } };
  expect(body.run.runner).toBe("agent");
  const row = page.locator(`[data-run-id="${body.run.id}"]`);
  await expect(row).toBeVisible();
  await expect(row).toContainText("succeeded", { timeout: 30_000 });
  await row.locator("button[aria-expanded]").click();
  await expect(row).toContainText("applied 3 migrations");
  await expect(row).not.toContainText("View run on GitHub");
});
