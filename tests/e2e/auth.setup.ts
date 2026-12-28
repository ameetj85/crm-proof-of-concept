import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, setUpTwoFactor, signIn, stateFile, type Account } from "./helpers";

for (const account of Object.keys(ACCOUNTS) as Account[]) {
  setup(`sign in as ${account}`, async ({ page }) => {
    await signIn(page, ACCOUNTS[account]);
    if (account === "admin") {
      await expect(page).toHaveURL(/\/account$/);
      await setUpTwoFactor(page);
      await page.goto("/dashboard");
    }
    await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
    await page.context().storageState({ path: stateFile(account) });
  });
}
