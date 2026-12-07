import { test } from '@playwright/test';

test('PBI 7891', async ({ page }) => {
  // Expected: Entering tomsmith and SuperSecretPassword! and clicking Login opens https://the-internet.herokuapp.com/secure.
  // Expected: The secure page shows the heading Secure Area.
  // Expected: The secure page shows a Logout link.
  await page.goto('https://the-internet.herokuapp.com/login');
});
