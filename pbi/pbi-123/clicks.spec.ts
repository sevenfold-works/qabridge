import { test, expect } from '@playwright/test';

test('test', async ({ page }) => {
  await page.goto('https://playwright.dev/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Playwright enables reliable web automation for testing, scripting, and AI agents.');
  await page.getByRole('link', { name: 'Get started' }).click();
});
