import { expect, test } from "@playwright/test";

test("renders the Iter foundation", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Iter");
  await expect(page.getByRole("heading", { name: "Iter" })).toBeVisible();
  await expect(page.getByText("Find your way through music.")).toBeVisible();
});
