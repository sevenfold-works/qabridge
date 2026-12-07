import { test } from '@playwright/test';

test('PBI 123', async ({ page }) => {
  await page.goto('https://playwright.dev/');
  await page.getByRole('link', { name: 'Get started' }).click();
  // Expected: The page has a link named Get started.
  // Expected: The page has a link named Testing documentation.
  // Expected: The page has a link named Get started.
});
