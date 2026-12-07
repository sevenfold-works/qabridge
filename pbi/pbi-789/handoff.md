# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://saucedemo.com Registered users must be able to authenticate into the Swag Labs storefront using valid credentials. Users must be able to add items to their shopping cart from the inventory page. Users must be able to view a summary of their selected items on the shopping cart page before initiating checkout. Users must provide required shipping details before reviewing their final order summary. Users must be able to submit their final order and receive confirmation that the transaction succeeded.

## Acceptance criteria

Entering a valid username and password (secret_sauce) logs the user in and redirects them to /inventory.html. Clicking Add to cart changes the button text to Remove and increases the red cart badge counter in the top-right corner by 1. Clicking the shopping cart icon navigates to /cart.html. Entering valid values in all three fields and clicking Continue navigates to /checkout-step-two.html. Clicking Finish on the overview page navigates to /checkout-complete.html. The confirmation page displays the heading Thank you for your order! and a Back Home button.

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
