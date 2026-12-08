import { test, expect } from '@playwright/test';

test('PBI 123', async ({ page }) => {
  // Expected: The page has a link named Get started.
  // Expected: Open the Playwright site at https://playwright.dev/ and confirm the homepage offers a way to get started.
  await page.goto('https://playwright.dev/');
  await expect(page.getByRole('link', { name: 'Get started', exact: true })).toBeVisible();

  // Expected: The page has a link named Testing documentation.
  await expect(page.getByRole('link', { name: 'Testing documentation', exact: true })).toBeVisible();
});
