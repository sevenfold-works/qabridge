import assert from "node:assert/strict";
import test from "node:test";
import { actionsFromWalk } from "../src/script.js";

test("a reply step uses a collected test id and skips a missing typed value", () => {
  const result = actionsFromWalk({
    steps: [
      "enter a valid username in the Username textbox [username].",
      "Enter secret_sauce in the Password textbox [password].",
      "Click the Login button [login-button].",
      "On the inventory page, click Add to cart [add-backpack].",
    ],
    screens: {
      screens: [
        {
          url: "https://example.test/",
          controls: [
            { role: "textbox", name: "Password", testId: "password" },
            { role: "button", name: "Login", testId: "login-button" },
          ],
        },
        {
          url: "https://example.test/inventory.html",
          controls: [{ role: "button", name: "Add to cart", testId: "add-backpack" }],
        },
      ],
    },
    expected: ["The user lands on /inventory.html."],
  });
  const script = result.lines.join("\n");
  assert.match(script, /\[data-test="password"\]/);
  assert.match(script, /fill\('secret_sauce'\)/);
  assert.match(script, /toHaveURL\(/);
  assert.match(script, /inventory\\.html/);
  assert.equal(result.gaps.some((gap) => gap.includes("[username]")), true);
  assert.equal(result.gaps.some((gap) => gap.includes("secret_sauce")), false);
});

test("a named link on a page without .html is asserted by role when it has no test id", () => {
  const result = actionsFromWalk({
    steps: [
      "Open https://playwright.dev/.",
      "On the homepage, look for the link named Get started.",
      "On the homepage, look for the link named Testing documentation.",
    ],
    screens: {
      screens: [
        {
          url: "https://playwright.dev/",
          controls: [
            { role: "link", name: "Docs" },
            { role: "link", name: "Get started" },
            { role: "link", name: "Testing documentation" },
          ],
        },
      ],
    },
    expected: [
      "The page has a link named Get started.",
      "The page has a link named Testing documentation.",
    ],
  });
  const script = result.lines.join("\n");
  assert.match(script, /goto\('https:\/\/playwright\.dev\/'\)/);
  assert.match(script, /getByRole\('link', \{ name: 'Get started', exact: true \}\)/);
  assert.match(script, /getByRole\('link', \{ name: 'Testing documentation', exact: true \}\)/);
  assert.equal(script.includes("Docs"), false);
  assert.match(result.sections[0].lines.join("\n"), /Get started/);
  assert.match(result.sections[1].lines.join("\n"), /Testing documentation/);
});

test("an expected sentence sits above the lines that carry it out", () => {
  const result = actionsFromWalk({
    steps: [
      "Enter standard_user in the Username textbox [username].",
      "Enter secret_sauce in the Password textbox [password].",
      "Click the Login button [login-button].",
      "On the inventory page, click Add to cart [add-backpack].",
      "Click the shopping cart icon [shopping-cart-link].",
    ],
    screens: {
      screens: [
        {
          url: "https://example.test/",
          controls: [
            { role: "textbox", name: "Username", testId: "username" },
            { role: "textbox", name: "Password", testId: "password" },
            { role: "button", name: "Login", testId: "login-button" },
          ],
        },
        {
          url: "https://example.test/inventory.html",
          controls: [
            { role: "button", name: "Add to cart", testId: "add-backpack" },
            { role: "link", name: "Cart", testId: "shopping-cart-link" },
          ],
        },
        {
          url: "https://example.test/cart.html",
          controls: [{ role: "link", name: "Cart", testId: "shopping-cart-link" }],
        },
      ],
    },
    expected: [
      "Entering a valid username and password (secret_sauce) logs the user in and redirects them to /inventory.html.",
      "Clicking Add to cart changes the button text to Remove.",
      "Clicking the shopping cart icon navigates to /cart.html.",
    ],
    checks: ["Users must view a summary of selected items on the shopping cart page before checkout."],
  });
  const login = result.sections[0];
  const added = result.sections[1];
  const cart = result.sections[2];
  assert.match(login.comments[0], /\/inventory\.html/);
  assert.match(login.lines.join("\n"), /fill\('standard_user'\)/);
  assert.match(login.lines.join("\n"), /toHaveURL/);
  assert.equal(login.lines.some((line) => line.includes("add-backpack")), false);
  assert.match(added.comments[0], /Add to cart/);
  assert.match(added.lines.join("\n"), /add-backpack/);
  assert.match(cart.comments.join("\n"), /shopping cart icon/);
  assert.match(cart.comments.join("\n"), /shopping cart page/);
  assert.match(cart.lines.join("\n"), /shopping-cart-link/);
  assert.ok(cart.lines.some((line) => line.includes("toHaveURL")));
});
