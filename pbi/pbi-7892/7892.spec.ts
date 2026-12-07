import { test } from '@playwright/test';

test('PBI 7892', async ({ page }) => {
  // Expected: Entering student and Password123 and clicking Submit opens https://practicetestautomation.com/logged-in-successfully/.
  await page.goto('https://practicetestautomation.com/practice-test-login/');
  await page.locator('[id="submit"]').click();

  // Expected: The logged-in page shows the heading Logged In Successfully.

  // Expected: The logged-in page shows a Log out link.
});
