# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://www.demoblaze.com/ A shopper can add Samsung galaxy s6 to the cart and see it there.

## Acceptance criteria

Opening Samsung galaxy s6, clicking Add to cart, and opening the cart shows that phone on https://www.demoblaze.com/cart.html. The cart page shows a Place Order button.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://www.demoblaze.com/
- link: PRODUCT STORE [nava]
- link: Home (current)
- link: Contact
- link: About us
- link: Cart [cartur]
- link: Log in [login2]
- link: Sign up [signin2]
- link: CATEGORIES [cat]
- link: Phones [itemc]
- link: Laptops [itemc]
- link: Monitors [itemc]
- link: Samsung galaxy s6
- link: Nokia lumia 1520
- link: Nexus 6
- link: Samsung galaxy s7
- link: Iphone 6 32gb
- link: Sony xperia z5
- link: HTC One M9
- link: Sony vaio i5
- link: Sony vaio i7
- button: Previous
- button: Next
- button: Previous [prev2]
- button: Next [next2]
- heading: Samsung galaxy s6
- heading: $360
- heading: Nokia lumia 1520
- heading: $820
- heading: Nexus 6
- heading: $650
- heading: Samsung galaxy s7
- heading: $800
- heading: Iphone 6 32gb
- heading: $790
- heading: Sony xperia z5
- heading: $320
- heading: HTC One M9
- heading: $700
- heading: Sony vaio i5
- heading: Sony vaio i7
- heading: About Us
- heading: Get in Touch
- heading: PRODUCT STORE

### https://www.demoblaze.com/prod.html?idp_=1
- link: PRODUCT STORE [nava]
- link: Home (current)
- link: Contact
- link: About us
- link: Cart [cartur]
- link: Log in [login2]
- link: Sign up [signin2]
- link: Add to cart
- heading: Samsung galaxy s6
- heading: $360 *includes tax
- heading: About Us
- heading: Get in Touch
- heading: PRODUCT STORE

### https://www.demoblaze.com/cart.html
- link: PRODUCT STORE [nava]
- link: Home (current)
- link: Contact
- link: About us
- link: Cart
- link: Log in [login2]
- link: Sign up [signin2]
- link: Delete
- button: Place Order
- heading: Products
- heading: Total
- heading: 360 [totalp]
- heading: About Us
- heading: Get in Touch
- heading: PRODUCT STORE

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
