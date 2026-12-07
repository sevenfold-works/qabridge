# Shopper buys Sauce Labs Backpack and reaches the order confirmation

PBI: 7900

## Preconditions

The Swag Labs login page at https://www.saucedemo.com/ is open. This purchase uses standard_user, secret_sauce, Jane, Doe, and 12345. The cart starts empty.

## Steps

1. On the login page, enter standard_user in the Username textbox [username].
2. Enter secret_sauce in the Password textbox [password].
3. Click the Login button [login-button].
4. On the inventory page, click Add to cart for Sauce Labs Backpack [add-to-cart-sauce-labs-backpack].
5. Click the cart icon [shopping-cart-link].
6. On the cart page, click Checkout [checkout].
7. On the checkout page, enter Jane in First Name [firstName].
8. Enter Doe in Last Name [lastName].
9. Enter 12345 in Zip/Postal Code [postalCode].
10. Click Continue [continue].
11. On the overview page, click Finish [finish].

## Expected results

- Level 1. Entering standard_user and secret_sauce and clicking Login opens the inventory page at /inventory.html.
- Level 2. Clicking Add to cart for Sauce Labs Backpack and then the cart opens the cart page at /cart.html.
- Level 3. Clicking Checkout opens the checkout page at /checkout-step-one.html.
- Level 4. Entering Jane, Doe, and 12345 and clicking Continue opens the overview page at /checkout-step-two.html.
- Level 5. Clicking Finish opens the confirmation page at /checkout-complete.html and shows the heading Thank you for your order! and a Back Home button.

## Checks

None kept.

## Gaps

None.
