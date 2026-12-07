import { test } from '@playwright/test';

test('PBI 7893', async ({ page }) => {
  // Expected: Choosing departure city Paris and destination city London and finding flights opens https://blazedemo.com/reserve.php.
  // Expected: The reserve page shows the heading Flights from Paris to London:.
  await page.goto('https://blazedemo.com/');
});
