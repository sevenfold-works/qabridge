import { test, expect } from '@playwright/test';

test('PBI 7900', async ({ page }) => {
  // Expected: Level 1. Entering standard_user and secret_sauce and clicking Login opens the inventory page at /inventory.html.
  await page.goto('https://www.saucedemo.com/');
  await page.locator('[data-test="username"]').fill('standard_user');
  await page.locator('[data-test="password"]').fill('secret_sauce');
  await page.locator('[data-test="login-button"]').click();
  await expect(page).toHaveURL(/\/inventory\.html/);

  // Expected: Level 2. Clicking Add to cart for Sauce Labs Backpack and then the cart opens the cart page at /cart.html.
  await page.locator('[data-test="add-to-cart-sauce-labs-backpack"]').click();
  await page.locator('[data-test="shopping-cart-link"]').click();
  await expect(page).toHaveURL(/\/cart\.html/);

  // Expected: Level 3. Clicking Checkout opens the checkout page at /checkout-step-one.html.
  await page.locator('[data-test="checkout"]').click();
  await page.locator('[data-test="firstName"]').fill('Jane');
  await page.locator('[data-test="lastName"]').fill('Doe');
  await page.locator('[data-test="postalCode"]').fill('12345');
  await expect(page).toHaveURL(/\/checkout-step-one\.html/);

  // Expected: Level 4. Entering Jane, Doe, and 12345 and clicking Continue opens the overview page at /checkout-step-two.html.
  await page.locator('[data-test="continue"]').click();
  await expect(page).toHaveURL(/\/checkout-step-two\.html/);

  // Expected: Level 5. Clicking Finish opens the confirmation page at /checkout-complete.html and shows the heading Thank you for your order! and a Back Home button.
  await page.locator('[data-test="finish"]').click();
  await expect(page).toHaveURL(/\/checkout-complete\.html/);
  await expect(page.locator('[data-test="back-to-products"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();
});
