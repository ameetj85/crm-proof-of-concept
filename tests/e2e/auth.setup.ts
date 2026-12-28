import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, signIn, stateFile, type Account } from "./helpers";

for (const account of Object.keys(ACCOUNTS) as Account[]) {
  setup(`sign in as ${account}`, async ({ page }) => {
    await signIn(page, ACCOUNTS[account]);
    await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
    await page.context().storageState({ path: stateFile(account) });
  });
}
