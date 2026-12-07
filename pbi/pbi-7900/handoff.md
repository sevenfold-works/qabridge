# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://www.saucedemo.com A shopper signs in, adds Sauce Labs Backpack, and completes checkout. The purchase uses standard_user and secret_sauce. The checkout name is Jane Doe and the postal code is 12345.

## Acceptance criteria

Level 1. Entering standard_user and secret_sauce and clicking Login opens the inventory page at /inventory.html. Level 2. Clicking Add to cart for Sauce Labs Backpack and then the cart opens the cart page at /cart.html. Level 3. Clicking Checkout opens the checkout page at /checkout-step-one.html. Level 4. Entering Jane, Doe, and 12345 and clicking Continue opens the overview page at /checkout-step-two.html. Level 5. Clicking Finish opens the confirmation page at /checkout-complete.html and shows the heading Thank you for your order! and a Back Home button.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://www.saucedemo.com/
- button: Login [login-button]
- textbox: Username [username]
- textbox: Password [password]
- heading: Accepted usernames are:
- heading: Password for all users:

### https://www.saucedemo.com/inventory.html
- link: X [social-x]
- link: Facebook [social-facebook]
- link: LinkedIn [social-linkedin]
- button: Open Menu [react-burger-menu-btn]
- button: Cart, empty [shopping-cart-link]
- button: View details for Sauce Labs Backpack [item-4-img-link]
- button: View details for Sauce Labs Backpack [item-4-title-link]
- button: Add to cart [add-to-cart-sauce-labs-backpack]
- button: View details for Sauce Labs Bike Light [item-0-img-link]
- button: View details for Sauce Labs Bike Light [item-0-title-link]
- button: Add to cart [add-to-cart-sauce-labs-bike-light]
- button: View details for Sauce Labs Bolt T-Shirt [item-1-img-link]
- button: View details for Sauce Labs Bolt T-Shirt [item-1-title-link]
- button: Add to cart [add-to-cart-sauce-labs-bolt-t-shirt]
- button: View details for Sauce Labs Fleece Jacket [item-5-img-link]
- button: View details for Sauce Labs Fleece Jacket [item-5-title-link]
- button: Add to cart [add-to-cart-sauce-labs-fleece-jacket]
- button: View details for Sauce Labs Onesie [item-2-img-link]
- button: View details for Sauce Labs Onesie [item-2-title-link]
- button: Add to cart [add-to-cart-sauce-labs-onesie]
- button: View details for Test.allTheThings() T-Shirt (Red) [item-3-img-link]
- button: View details for Test.allTheThings() T-Shirt (Red) [item-3-title-link]
- button: Add to cart [add-to-cart-test.allthethings()-t-shirt-(red)]
- combobox: Sort products [product-sort-container]

### https://www.saucedemo.com/cart.html
- link: X [social-x]
- link: Facebook [social-facebook]
- link: LinkedIn [social-linkedin]
- button: Open Menu [react-burger-menu-btn]
- button: Cart, 1 items [shopping-cart-link]
- button: View details for Sauce Labs Backpack [item-4-title-link]
- button: Remove [remove-sauce-labs-backpack]
- button: Continue Shopping [continue-shopping]
- button: Checkout [checkout]

### https://www.saucedemo.com/checkout-step-one.html
- link: X [social-x]
- link: Facebook [social-facebook]
- link: LinkedIn [social-linkedin]
- button: Open Menu [react-burger-menu-btn]
- button: Cart, 1 items [shopping-cart-link]
- button: Cancel [cancel]
- button: Continue [continue]
- textbox: First Name [firstName]
- textbox: Last Name [lastName]
- textbox: Zip/Postal Code [postalCode]

### https://www.saucedemo.com/checkout-step-two.html
- link: X [social-x]
- link: Facebook [social-facebook]
- link: LinkedIn [social-linkedin]
- button: Open Menu [react-burger-menu-btn]
- button: Cart, 1 items [shopping-cart-link]
- button: View details for Sauce Labs Backpack [item-4-title-link]
- button: Cancel [cancel]
- button: Finish [finish]

### https://www.saucedemo.com/checkout-complete.html
- link: X [social-x]
- link: Facebook [social-facebook]
- link: LinkedIn [social-linkedin]
- button: Open Menu [react-burger-menu-btn]
- button: Cart, empty [shopping-cart-link]
- button: Back Home [back-to-products]
- button: Generate PDF order [generate-pdf-order]
- heading: Thank you for your order! [complete-header]

Save the reply as copilot-reply.json in this folder. The reply is JSON:

```json
{
  "title": "",
  "preconditions": "",
  "steps": [],
  "expectedResults": [
    {
      "text": "",
      "source": "pbi"
    }
  ],
  "checks": [
    {
      "text": "",
      "source": "pbi"
    }
  ],
  "gaps": []
}
```

source is pbi or person. An expected result labeled pbi must be a sentence from the description or acceptance criteria above.
