import { test } from '@playwright/test';

test('PBI 7894', async ({ page }) => {
  // Expected: Entering locked_out_user and secret_sauce and clicking Login stays on https://www.saucedemo.com/.
  await page.goto('https://www.saucedemo.com/');
  await page.locator('[data-test="username"]').fill('locked_out_user');
  await page.locator('[data-test="password"]').fill('secret_sauce');
  await page.locator('[data-test="login-button"]').click();

  // Expected: The login page shows the message Epic sadface: Sorry, this user has been locked out.
});
