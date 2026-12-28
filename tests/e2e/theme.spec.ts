import { expect, test } from "@playwright/test";
import { stateFile } from "./helpers";

test.use({ storageState: stateFile("rep"), colorScheme: "light" });

test("theme button switches both ways and the choice is remembered", async ({ page }) => {
  const html = page.locator("html");
  const toggle = page.getByRole("button", { name: "Switch between light and dark theme" });
  await page.goto("/dashboard");
  await expect(html).toHaveClass(/\blight\b/);
  await toggle.click();
  await expect(html).toHaveClass(/\bdark\b/);
  await page.goto("/contacts");
  await expect(html).toHaveClass(/\bdark\b/);
  await toggle.click();
  await expect(html).toHaveClass(/\blight\b/);
});
