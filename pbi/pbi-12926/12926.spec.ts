import { test, expect } from '@playwright/test';

test('PBI 12926', async ({ page }) => {
  // Expected: Level 1. Clicking the Log In button opens /overview.htm and shows the heading Accounts Overview.
  await page.goto('https://parabank.parasoft.com/parabank/index.htm');
  await page.locator('[name="username"]').fill('qb12926a');
  await page.locator('[name="password"]').fill('bridge12926');
  await expect(page).toHaveURL(/\/parabank\/index\.htm/);
  await page.getByRole('button', { name: 'Log In', exact: true }).click();
  await expect(page).toHaveURL(/\/overview\.htm/);
  await expect(page.getByRole('heading', { name: 'Accounts Overview' })).toBeVisible();

  // Expected: Level 2. Clicking the Open New Account link opens /openaccount.htm and shows the heading Open New Account.
  await page.getByRole('link', { name: 'Open New Account', exact: true }).click();
  await expect(page).toHaveURL(/\/openaccount\.htm/);

  // Expected: Level 3. Clicking the Open New Account button shows the heading Account Opened!
  await expect(page.getByRole('heading', { name: 'Open New Account' })).toBeVisible();
  await page.locator('[id="type"]').selectOption({ label: 'SAVINGS' });
  await expect(page).toHaveURL(/\/parabank\/openaccount\.htm/);
  await page.getByRole('button', { name: 'Open New Account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Account Opened!' })).toBeVisible();

  // Expected: Level 4. Clicking the Bill Pay link opens /billpay.htm and shows the heading Bill Payment Service.
  await page.getByRole('link', { name: 'Bill Pay', exact: true }).click();
  await expect(page).toHaveURL(/\/billpay\.htm/);
  await expect(page.getByRole('heading', { name: 'Bill Payment Service' })).toBeVisible();

  // Expected: Level 5. Clicking the Send Payment button shows the heading Bill Payment Complete.
  await page.locator('[name="payee.name"]').fill('City Water');
  await page.locator('[name="payee.address.street"]').fill('10 Test Lane');
  await page.locator('[name="payee.address.city"]').fill('Austin');
  await page.locator('[name="payee.address.state"]').fill('TX');
  await page.locator('[name="payee.address.zipCode"]').fill('78701');
  await page.locator('[name="payee.phoneNumber"]').fill('5125550199');
  await page.locator('[name="payee.accountNumber"]').fill('99999');
  await page.locator('[name="verifyAccount"]').fill('99999');
  await page.locator('[name="amount"]').fill('1');
  await expect(page).toHaveURL(/\/parabank\/billpay\.htm/);
  await page.getByRole('button', { name: 'Send Payment', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bill Payment Complete' })).toBeVisible();

  // Expected: Level 6. Clicking the Find Transactions link opens /findtrans.htm and shows the heading Find Transactions.
  await page.getByRole('link', { name: 'Find Transactions', exact: true }).click();
  await expect(page).toHaveURL(/\/findtrans\.htm/);
  await expect(page.getByRole('heading', { name: 'Find Transactions' })).toBeVisible();

  // Expected: Level 7. Clicking the FIND TRANSACTIONS button shows the heading Transaction Results.
  await page.locator('[id="amount"]').fill('1');
  await expect(page).toHaveURL(/\/parabank\/findtrans\.htm/);
  await page.locator('[id="findByAmount"]').click();
  await expect(page.getByRole('heading', { name: 'Transaction Results' })).toBeVisible();

  // Expected: Level 8. Clicking the Update Contact Info link opens /updateprofile.htm and shows the heading Update Profile.
  await page.getByRole('link', { name: 'Update Contact Info', exact: true }).click();
  await expect(page).toHaveURL(/\/updateprofile\.htm/);

  // Expected: Level 10. Clicking the Log Out link returns to /index.htm and shows the heading Customer Login.
  await expect(page.getByRole('heading', { name: 'Update Profile' })).toBeVisible();
  await page.locator('[id="customer.firstName"]').fill('Quinn');
  await page.locator('[id="customer.lastName"]').fill('Bridge');
  await page.locator('[id="customer.address.street"]').fill('10 Test Lane');
  await page.locator('[id="customer.address.city"]').fill('Austin');
  await page.locator('[id="customer.address.state"]').fill('TX');
  await page.locator('[id="customer.address.zipCode"]').fill('78701');
  await page.locator('[id="customer.phoneNumber"]').fill('5125550199');

  // Expected: Level 9. Clicking the Update Profile button shows the heading Profile Updated.
  await expect(page).toHaveURL(/\/parabank\/updateprofile\.htm/);
  await page.getByRole('button', { name: 'Update Profile', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Profile Updated' })).toBeVisible();

  // Expected: Level 10. Clicking the Log Out link returns to /index.htm and shows the heading Customer Login.
  await page.getByRole('link', { name: 'Log Out', exact: true }).click();
  await expect(page).toHaveURL(/\/index\.htm/);
  await expect(page.getByRole('heading', { name: 'Customer Login' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bill Pay', exact: true })).toBeVisible();
});
