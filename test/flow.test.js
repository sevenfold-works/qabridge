import assert from "node:assert/strict";
import test from "node:test";
import { screenChoices } from "../src/guide/flow.js";
import { cleanUrl } from "../src/guide/session.js";

const recording = {
  screens: [
    { url: "https://app.example.test/index.htm", controls: [{ role: "heading", name: "Sign in" }] },
    { url: "https://login.example.test/sso", controls: [{ role: "heading", name: "Company login" }] },
    { url: "https://mail.example.test/inbox", controls: [{ role: "heading", name: "Inbox" }] },
  ],
  events: [
    { type: "screen", tab: 1, url: "https://app.example.test/index.htm", heading: "Sign in" },
    { type: "click", tab: 1, role: "link", name: "Company login", url: "https://app.example.test/index.htm" },
    { type: "screen", tab: 1, url: "https://login.example.test/sso", heading: "Company login" },
    { type: "fill", tab: 1, role: "textbox", name: "Password", secret: true, url: "https://login.example.test/sso" },
    { type: "tab", tab: 2 },
    { type: "screen", tab: 2, url: "https://mail.example.test/inbox", heading: "Inbox" },
    { type: "click", tab: 2, role: "link", name: "Private subject", url: "https://mail.example.test/inbox" },
    { type: "back", tab: 1 },
  ],
};

test("addresses drop queries, fragments, path parameters and credentials", () => {
  assert.equal(cleanUrl("https://a.test/p;jsessionid=X/q.htm?token=1#f"), "https://a.test/p/q.htm");
  assert.equal(cleanUrl("https://user:pw@a.test/"), null);
  assert.equal(cleanUrl("file:///etc/passwd"), null);
  assert.equal(cleanUrl("about:blank"), null);
});

test("screens on the PBI's site are preselected; others are left for the tester to add", () => {
  const choices = screenChoices(recording, "Application URL: https://app.example.test/index.htm");
  assert.deepEqual(choices.map(c => c.keep), [true, false, false]);
  assert.deepEqual(choices.map(c => c.acted), [true, true, true]);
  // Without an address in the PBI, matching names decide; otherwise every acted screen is offered.
  assert.deepEqual(screenChoices(recording, "Open the Inbox").map(c => c.keep), [false, false, true]);
  assert.deepEqual(screenChoices(recording, "Nothing related").map(c => c.keep), [true, true, true]);
});
