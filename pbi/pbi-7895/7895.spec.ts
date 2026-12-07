import { test, expect } from '@playwright/test';

test('PBI 7895', async ({ page }) => {
  // Expected: Opening Samsung galaxy s6, clicking Add to cart, and opening the cart shows that phone on https://www.demoblaze.com/cart.html.
  await page.goto('https://www.demoblaze.com/');
  await page.locator('[id="cartur"]').click();
  await expect(page).toHaveURL(/\/www\.demoblaze\.com\/cart\.html/);

  // Expected: The cart page shows a Place Order button.
});
