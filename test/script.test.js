import assert from "node:assert/strict";
import test from "node:test";
import { actionsFromWalk } from "../src/script.js";

test("a two-click cart instruction does not check its destination after the first click", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://example.test/items.html", controls: [
        { role: "button", name: "Add to cart", testId: "add" },
        { role: "button", name: "Cart, full", testId: "cart" },
      ] },
      { url: "https://example.test/cart.html", controls: [{ role: "button", name: "Checkout" }] },
    ] },
    steps: ["Click Add to cart [add].", "Click the cart icon [cart].", "Click Checkout."],
    expected: ["Clicking Add to cart and then the cart opens /cart.html."],
  });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines[2], /cart.*click/);
  assert.match(result.lines[3], /toHaveURL.*cart/);
  assert.match(result.lines[4], /Checkout.*click/);
  assert.equal(result.lines.some((line) => line.includes("noteStep")), false);
  assert.deepEqual(result.sections.flatMap((section) => section.ns), [1, 2, 3]);
});

test("a wizard can reuse one dropdown id when each step names its question", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/survey", controls: [
      { role: "combobox", name: "How satisfied are you with the tools?", testId: "answer", testAttr: "id" },
      { role: "combobox", name: "Would you recommend this to a colleague?", testId: "answer", testAttr: "id" },
      { role: "button", name: "Next", testId: "next", testAttr: "id" },
    ] }] },
    steps: [
      "Choose Yes in How satisfied are you with the tools? [answer].",
      "Click the Next button [next].",
      "Choose No in Would you recommend this to a colleague? [answer].",
    ],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.op === "choose").map(op => [op.value, op.name || op.testId]), [
    ["Yes", "How satisfied are you with the tools?"],
    ["No", "Would you recommend this to a colleague?"],
  ]);
});

test("a combobox still builds when an older screen stored the open option list as its name", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/survey", controls: [
      { role: "combobox", name: "Select -- Very long choice label 1 ending Very long choice label 2 ending Very l" },
      { role: "option", name: "20-29 hours" },
    ] }] },
    steps: ["Click the Select -- combobox."],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.op === "click").map(op => [op.role, op.name]), [
    ["combobox", "Select -- Very long choice label 1 ending Very long choice label 2 ending Very l"],
  ]);
});

test("a survey Yes option builds even when another question also has Yes", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/survey", controls: [
      { role: "combobox", name: "Select --", testId: "emp", testAttr: "id" },
      { role: "option", name: "Yes" },
      { role: "option", name: "Yes", testId: "choice10003", testAttr: "id" },
      { role: "option", name: "No", testId: "choice10004", testAttr: "id" },
      { role: "option", name: "20-29 hours" },
      { role: "button", name: "Continue --", testId: "cont", testAttr: "id" },
    ] }] },
    steps: [
      "Hover the Select -- combobox.",
      "Click the 20-29 hours option.",
      "Click the Yes option.",
      "Click the Continue -- button.",
    ],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.n && op.op !== "open").map(op => [op.op, op.role || op.testId, op.name || op.testId]), [
    ["hover", "combobox", "Select --"],
    ["click", "option", "20-29 hours"],
    ["click", "option", "Yes"],
    ["click", "cont", "cont"],
  ]);
});

test("ambiguous names and reused ids are gaps, not a guess at the first control", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [
      { role: "button", name: "Edit", testId: "first" },
      { role: "button", name: "Edit", testId: "second" },
      { role: "button", name: "Open", testId: "row", testAttr: "name" },
      { role: "button", name: "Open", testId: "row", testAttr: "id" },
      { role: "button", name: "Go" },
    ] }] },
    steps: ["Click Edit.", "Click Open [row].", "Click the Go button.", "Click the Edit button [second]."],
  });
  assert.deepEqual(result.issues.map((issue) => issue.number), [1, 2]);
  assert.equal(result.actions, 2);
  assert.match(result.lines[1], /name: 'Go'/);
  assert.match(result.lines[2], /second/);
});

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

test("a bank page can be filled by field name, chosen from a list, and checked after the click", () => {
  const result = actionsFromWalk({
    steps: [
      "Enter qb12926a in Username [username].",
      "Enter bridge12926 in Password [password].",
      "Click the Log In button.",
      "Click the Open New Account link.",
      "Choose SAVINGS [type].",
      "Click the Open New Account button.",
    ],
    screens: {
      screens: [
        {
          url: "https://parabank.parasoft.com/parabank/index.htm",
          controls: [
            { role: "textbox", name: "Username", testId: "username", testAttr: "name" },
            { role: "textbox", name: "Password", testId: "password", testAttr: "name" },
            { role: "button", name: "Log In" },
            { role: "heading", name: "Customer Login" },
          ],
        },
        {
          url: "https://parabank.parasoft.com/parabank/overview.htm",
          controls: [
            { role: "link", name: "Open New Account" },
            { role: "heading", name: "Accounts Overview" },
          ],
        },
        {
          url: "https://parabank.parasoft.com/parabank/openaccount.htm",
          controls: [
            { role: "heading", name: "Open New Account" },
            { role: "combobox", name: "CHECKING", testId: "type", testAttr: "id" },
            { role: "button", name: "Open New Account" },
            { role: "heading", name: "Account Opened!", hidden: true },
          ],
        },
      ],
    },
    expected: [
      "Clicking the Log In button opens /overview.htm and shows the heading Accounts Overview.",
      "Clicking the Open New Account link opens /openaccount.htm and shows the heading Open New Account.",
      "Clicking the Open New Account button shows the heading Account Opened!",
    ],
  });
  const script = result.lines.join("\n");
  assert.match(script, /\[name="username"\]/);
  assert.match(script, /fill\('qb12926a'\)/);
  assert.match(script, /getByRole\('button', \{ name: 'Log In', exact: true \}\)/);
  assert.match(script, /toHaveURL\(\/\\\/overview\\.htm\/\)/);
  assert.match(script, /heading', \{ name: 'Accounts Overview' \}/);
  assert.match(script, /selectOption\(\{ label: 'SAVINGS' \}\)/);
  assert.match(script, /heading', \{ name: 'Account Opened!' \}/);
  assert.equal(result.gaps.length, 0);
});

test("a Fiori search box is filled by its name and a prefixed id is matched from the end", () => {
  const result = actionsFromWalk({
    steps: [
      "Enter shoes in the Search field.",
      "Click the Save button [saveBtn].",
      "Click the Dark mode switch.",
    ],
    screens: {
      screens: [
        {
          url: "https://fiori.example/app.html",
          controls: [
            { role: "searchbox", name: "Search" },
            { role: "button", name: "Save", testId: "saveBtn", testAttr: "id-suffix" },
            { role: "switch", name: "Dark mode" },
          ],
        },
      ],
    },
    expected: ["The search page shows the heading Products."],
  });
  const script = result.lines.join("\n");
  assert.match(script, /getByRole\('searchbox', \{ name: 'Search', exact: true \}\)\.fill\('shoes'\)/);
  assert.match(script, /\[id\$="--saveBtn"\]/);
  assert.match(script, /getByRole\('switch', \{ name: 'Dark mode', exact: true \}\)\.click\(\)/);
  assert.equal(result.gaps.length, 0);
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

test("the browser Back button becomes goBack and exact names beat case-only duplicates", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://example.test/apps", controls: [
        { role: "link", name: "Assessments" },
        { role: "link", name: "Reports" },
      ] },
      { url: "https://example.test/assessments", controls: [
        { role: "link", name: "ASSESSMENTS" },
        { role: "heading", name: "Assessments" },
      ] },
    ] },
    steps: [
      "Click the Assessments link.",
      "Click the browser's Back button.",
      "Click the Assessments link.",
    ],
  });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join("\n"), /name: 'Assessments'/);
  assert.equal(result.lines.filter((line) => line.includes("goBack()")).length, 1);
  assert.equal(result.lines.join("\n").includes("ASSESSMENTS"), false);
});

test("a wait step pauses for the time the tester wrote", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [{ role: "button", name: "Save" }] }] },
    steps: ["Wait for 5 seconds.", "Click the Save button."],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.op === "wait"), [{ n: 1, op: "wait", ms: 5000 }]);
});

test("Hover opens a menu before a click", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [
      { role: "link", name: "Programs" },
      { role: "link", name: "ADEConnect" },
    ] }] },
    steps: ["Hover over the Programs link.", "Click the ADEConnect link."],
  });
  assert.deepEqual(result.issues, []);
  const script = result.lines.join("\n");
  assert.match(script, /hoverNav\('Programs'\)/);
  assert.match(script, /ADEConnect.*\.click\(\)/);
});

test("a submenu click hovers the menus that hide it, then clicks the leaf", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/apps", controls: [
      { role: "button", name: "Help" },
      { role: "menuitem", name: "References" },
      { role: "menuitem", name: "Supporting Documents" },
    ] }] },
    steps: [
      "Hover the Help button.",
      "Hover the References menuitem.",
      "Click the Supporting Documents menuitem.",
    ],
  });
  assert.deepEqual(result.issues, []);
  const script = result.lines.join("\n");
  const help = script.indexOf("getByRole('button', { name: 'Help', exact: true }).hover()");
  const refs = script.indexOf("getByRole('menuitem', { name: 'References', exact: true }).hover()");
  const leaf = script.indexOf("getByRole('menuitem', { name: 'Supporting Documents', exact: true }).click()");
  assert.ok(help >= 0 && refs > help && leaf > refs, script);
  assert.deepEqual(result.plays.filter(op => op.op !== "open").map(op => op.op), ["hover", "hover", "click"]);
});

test("a collected menuitemradio is a click, not a missing control", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [
      { role: "menuitemradio", name: "AVAILABILITY" },
      { role: "button", name: "AVAILABILITY" },
    ] }] },
    steps: ["Click the AVAILABILITY menuitemradio."],
  });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join("\n"), /getByRole\('menuitemradio', \{ name: 'AVAILABILITY', exact: true \}\)\.click\(\)/);
  assert.deepEqual(result.plays.filter(op => op.op === "click").map(op => [op.role, op.name]), [
    ["menuitemradio", "AVAILABILITY"],
  ]);
});

test("close-tab steps are accepted so build can finish", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [
      { role: "link", name: "Home" },
    ] }] },
    steps: [
      "Click the Home link.",
      "Close the new browser tab.",
      "Close the original browser tab.",
    ],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.op === "closeTab").map(op => [op.n, op.which]), [
    [2, "new"],
    [3, "original"],
  ]);
});

test("a collected menu item is a click, not a missing control", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/admin/pso-contact", controls: [
      { role: "menuitem", name: "Supporting Documents" },
      { role: "menuitem", name: "More Information" },
      { role: "link", name: "Supporting Documents" },
    ] }] },
    steps: ["Click the Supporting Documents menuitem."],
  });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join("\n"), /getByRole\('menuitem', \{ name: 'Supporting Documents', exact: true \}\)\.click\(\)/);
});

test("hover then click the same name uses the dropdown item", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/", controls: [
      { role: "link", name: "ADEConnect" },
    ] }] },
    steps: ["Hover over the ADEConnect link.", "Click the ADEConnect link."],
  });
  assert.deepEqual(result.issues, []);
  const script = result.lines.join("\n");
  assert.match(script, /hoverNav\('ADEConnect'\)/);
  assert.match(script, /clickNavOrMenu\('ADEConnect'\)/);
});


test("a PBI section is checked on the page its step reached, inline before going back", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://gov.test/", controls: [
        { role: "link", name: "Parent & Families" },
      ] },
      { url: "https://gov.test/parents", controls: [
        { role: "heading", name: "Parents & Families" },
        { role: "heading", name: "Handbooks" },
      ] },
    ] },
    steps: [
      "Open https://gov.test/.",
      "Click the Parent & Families link.",
      "Go back.",
    ],
    landings: [
      { step: 1, url: "https://gov.test/" },
      { step: 2, url: "https://gov.test/parents" },
      { step: 3, url: "https://gov.test/" },
    ],
    anchored: [{ step: 2, text: "parent and families :Handbooks" }],
    expected: ["parent and families :Handbooks"],
  });
  assert.deepEqual(result.issues, []);
  const clickAt = result.lines.findIndex((line) => line.includes("Parent & Families") && line.includes("click"));
  const checkAt = result.lines.findIndex((line) => line.includes("Handbooks"));
  const backAt = result.lines.indexOf("await page.goBack();");
  // The section check runs right after its click and before going back.
  assert.equal(checkAt, clickAt + 1);
  assert.ok(checkAt < backAt);
  assert.match(result.lines.join("\n"), /getByRole\('heading', \{ name: 'Handbooks' \}\)/);
});

test("a menu-lists requirement checks each named item on the page the step opened, matched tolerantly", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://gov.test/", controls: [
        { role: "link", name: "Parents" },
        { role: "link", name: "Parent & Families" },
        { role: "link", name: "Military Career Information" },
        { role: "link", name: "Senate Youth Scholarship Program" },
      ] },
    ] },
    steps: [
      "Open https://gov.test/.",
      "Hover over the Parents link.",
      "Click the Parents link.",
    ],
    // The click opens a submenu without navigating, so the step stays on the same page.
    landings: [
      { step: 1, url: "https://gov.test/" },
      { step: 2, url: "https://gov.test/" },
      { step: 3, url: "https://gov.test/" },
    ],
    anchored: [{ step: 3, text: "parent and families, military career information, senate youth scholarship program menus are listed" }],
    expected: ["parent and families, military career information, senate youth scholarship program menus are listed"],
  });
  assert.deepEqual(result.issues, []);
  const script = result.lines.join("\n");
  // "parent and families" matches "Parent & Families" despite & vs and and the casing.
  assert.match(script, /getByRole\('link', \{ name: 'Parent & Families', exact: true \}\)\)\.toBeVisible/);
  assert.match(script, /getByRole\('link', \{ name: 'Military Career Information', exact: true \}\)\)\.toBeVisible/);
  assert.match(script, /getByRole\('link', \{ name: 'Senate Youth Scholarship Program', exact: true \}\)\)\.toBeVisible/);
  // The top-level "Parents" link is not one of the listed items, so it is not asserted.
  assert.equal(/name: 'Parents', exact: true \}\)\)\.toBeVisible/.test(script), false);
});

test("a new-tab link is opened in its own tab, checked there, and its compensating go-back is dropped", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://gov.test/", controls: [
        { role: "link", name: "Parent & Families" },
        { role: "link", name: "School Report Cards" },
      ] },
      { url: "https://gov.test/parents", controls: [
        { role: "heading", name: "Handbooks" },
      ] },
      { url: "https://cards.gov.test/", controls: [
        { role: "heading", name: "State Level Reports" },
      ] },
    ] },
    steps: [
      "Open https://gov.test/.",
      "Click the Parent & Families link.",
      "Go back.",
      "Click the School Report Cards link.",
      "Go back.",
    ],
    landings: [
      { step: 1, url: "https://gov.test/" },
      { step: 2, url: "https://gov.test/parents" },
      { step: 3, url: "https://gov.test/" },
      { step: 4, url: "https://cards.gov.test/", newTab: true },
      { step: 5, url: "https://gov.test/" },
    ],
    anchored: [
      { step: 2, text: "parent and families :Handbooks" },
      { step: 4, text: "school report cards :State Level Reports" },
    ],
    expected: ["parent and families :Handbooks", "school report cards :State Level Reports"],
  });
  assert.deepEqual(result.issues, []);
  const script = result.lines.join("\n");
  // The second tab is captured, checked in that tab, then closed.
  assert.match(script, /const tab1Open = page\.context\(\)\.waitForEvent\('page'\);/);
  assert.match(script, /const tab1 = await tab1Open;/);
  assert.match(script, /await tab1\.waitForLoadState\(\);/);
  assert.match(script, /await expect\(tab1\.getByRole\('heading', \{ name: 'State Level Reports' \}\)\)\.toBeVisible\(\);/);
  assert.match(script, /await tab1\.close\(\);/);
  // The main page never moved, so only the first go-back (after a same-tab click) is kept.
  assert.equal(result.lines.filter((line) => line === "await page.goBack();").length, 1);
});

test("parenthetical notes do not break Assessments matching", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/apps", controls: [
      { role: "link", name: "Assessments" },
      { role: "link", name: "Assessments Admin Portal" },
    ] }] },
    steps: ["Click the Assessments link (exact name, not Assessments Admin Portal)."],
  });
  assert.deepEqual(result.issues, []);
  assert.match(result.lines.join("\n"), /name: 'Assessments'/);
});
