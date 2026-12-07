import assert from "node:assert/strict";
import test from "node:test";
import { rememberPage, screenList } from "../src/screens.js";

test("addresses and a named page are listed once", () => {
  const screens = screenList(
    "Application URL: https://saucedemo.com",
    "Open /inventory.html. Then open /inventory.html again. The confirmation page shows the result.",
  );
  assert.deepEqual(screens, ["https://saucedemo.com", "/inventory.html", "confirmation page"]);
});

test("a later look at the same address replaces its controls", () => {
  const first = rememberPage([], {
    url: "https://example.test/cart.html",
    controls: [{ role: "button", name: "Checkout" }, { role: "button", name: "Checkout" }],
  });
  const second = rememberPage(first, {
    url: "https://example.test/cart.html",
    controls: [{ role: "link", name: "Continue Shopping" }],
  });
  assert.equal(second.length, 1);
  assert.deepEqual(second[0].controls, [{ role: "link", name: "Continue Shopping" }]);
});

test("buttons that share a name stay separate when their test ids differ", () => {
  const pages = rememberPage([], {
    url: "https://example.test/inventory.html",
    controls: [
      { role: "button", name: "Add to cart", testId: "add-to-cart-sauce-labs-backpack" },
      { role: "button", name: "Add to cart", testId: "add-to-cart-sauce-labs-bike-light" },
      { role: "button", name: "Add to cart", testId: "add-to-cart-sauce-labs-backpack" },
    ],
  });
  assert.deepEqual(pages[0].controls, [
    { role: "button", name: "Add to cart", testId: "add-to-cart-sauce-labs-backpack" },
    { role: "button", name: "Add to cart", testId: "add-to-cart-sauce-labs-bike-light" },
  ]);
});
