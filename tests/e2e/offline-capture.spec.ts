import { expect, test } from "@playwright/test";
import path from "node:path";

test("queues a capture while offline", async ({ page }) => {
  await page.goto("/capture");
  await page.context().setOffline(true);

  const file = path.join(process.cwd(), "tests/fixtures/sample-photo.svg");
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Take Photo" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(file);

  await expect(page.getByText(/Queued offline|Saved locally/)).toBeVisible();
  await page.goto("/gallery");
  await expect(page.getByText("Queued")).toBeVisible();

  await page.context().setOffline(false);
});
