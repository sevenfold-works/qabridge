import { test, expect } from '@playwright/test';

test('PBI 789', async ({ page }) => {
  // Expected: Entering a valid username and password (secret_sauce) logs the user in and redirects them to /inventory.html.
  await page.goto('https://www.saucedemo.com/');
  await page.locator('[data-test="username"]').fill('standard_user');
  await page.locator('[data-test="password"]').fill('secret_sauce');
  await page.locator('[data-test="login-button"]').click();
  await expect(page).toHaveURL(/\/inventory\.html/);

  // Expected: Clicking Add to cart changes the button text to Remove and increases the red cart badge counter in the top-right corner by 1.
  await page.locator('[data-test="add-to-cart-sauce-labs-backpack"]').click();

  // Expected: Clicking the shopping cart icon navigates to /cart.html.
  // Expected: Users must be able to view a summary of their selected items on the shopping cart page before initiating checkout.
  await page.locator('[data-test="shopping-cart-link"]').click();
  await expect(page).toHaveURL(/\/cart\.html/);

  // Expected: Entering valid values in all three fields and clicking Continue navigates to /checkout-step-two.html.
  await page.locator('[data-test="checkout"]').click();
  await page.locator('[data-test="firstName"]').fill('Jane');
  await page.locator('[data-test="lastName"]').fill('Doe');
  await page.locator('[data-test="postalCode"]').fill('12345');
  await page.locator('[data-test="continue"]').click();
  await expect(page).toHaveURL(/\/checkout-step-two\.html/);

  // Expected: Clicking Finish on the overview page navigates to /checkout-complete.html.
  await page.locator('[data-test="finish"]').click();
  await expect(page).toHaveURL(/\/checkout-complete\.html/);

  // Expected: The confirmation page displays the heading Thank you for your order! and a Back Home button.
  await expect(page.locator('[data-test="back-to-products"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thank you for your order!' })).toBeVisible();

  // Expected: Users must provide required shipping details before reviewing their final order summary.
  // Expected: Users must be able to submit their final order and receive confirmation that the transaction succeeded.
});
