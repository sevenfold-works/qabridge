# Registered user logs in, adds an item to the cart, checks out and sees the order confirmation

PBI: 789

## Preconditions

The Swag Labs login page at https://saucedemo.com is open. The purchase uses standard_user and password secret_sauce. The cart is empty.

## Steps

1. On the login page, enter standard_user in the Username textbox [username].
2. Enter secret_sauce in the Password textbox [password].
3. Click the Login button [login-button].
4. On the inventory page, click Add to cart for Sauce Labs Backpack [add-to-cart-sauce-labs-backpack].
5. Click the shopping cart icon [shopping-cart-link].
6. On the cart page, click Checkout [checkout].
7. On the checkout information page, enter Jane in First Name [firstName].
8. Enter Doe in Last Name [lastName].
9. Enter 12345 in Zip/Postal Code [postalCode].
10. Click Continue [continue].
11. On the overview page, click Finish [finish].

## Expected results

- Entering a valid username and password (secret_sauce) logs the user in and redirects them to /inventory.html.
- Clicking Add to cart changes the button text to Remove and increases the red cart badge counter in the top-right corner by 1.
- Clicking the shopping cart icon navigates to /cart.html.
- Entering valid values in all three fields and clicking Continue navigates to /checkout-step-two.html.
- Clicking Finish on the overview page navigates to /checkout-complete.html.
- The confirmation page displays the heading Thank you for your order! and a Back Home button.

## Checks

- Users must be able to view a summary of their selected items on the shopping cart page before initiating checkout.
- Users must provide required shipping details before reviewing their final order summary.
- Users must be able to submit their final order and receive confirmation that the transaction succeeded.

## Gaps

- The person named standard_user for this purchase. locked_out_user, problem_user, performance_glitch_user, error_user, and visual_user are not used here. Password for this user is secret_sauce.
- The person supplied test checkout values Jane, Doe, and 12345. SauceDemo accepts any non-empty shipping fields.
- The file does not say which item to add. Sauce Labs Backpack was used because it is the only item shown on the cart and overview pages.
- No acceptance criterion says what happens after clicking Checkout on the cart page. The locator list shows /checkout-step-one.html, but no expected result is stated for it.
- No acceptance criterion says what the cart page or overview page must show for the item (name, quantity, price, totals), so those details are not checked.
- The Remove button state and the cart badge value on later pages are not covered by any criterion beyond the inventory page.
- The Generate PDF order button on the confirmation page has no description or criterion, so it is not covered.
- No negative cases are described, such as invalid credentials or missing required checkout fields.
