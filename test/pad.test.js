import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildPadFlow, writePadFlow } from "../src/pad.js";
import { tempFolder, write } from "../src/support.js";

const native = {
  clickDelayMs: 500,
  steps: [
    {
      id: "S1",
      text: "Open https://parabank.parasoft.com/parabank/index.htm.",
      keep: true,
      do: [{ op: "open", url: "https://parabank.parasoft.com/parabank/index.htm" }],
    },
    {
      id: "S2",
      text: "Enter ${QA_USER_ID_12926} in username [username].",
      keep: true,
      do: [{ op: "fill", testId: "username", testAttr: "name", env: "QA_USER_ID_12926" }],
    },
    {
      id: "S3",
      text: "Enter ${QA_PASSWORD_12926} in password [password].",
      keep: true,
      do: [{ op: "fill", testId: "password", testAttr: "name", env: "QA_PASSWORD_12926" }],
    },
    {
      id: "A1",
      text: "Click the Log In button.",
      keep: true,
      do: [
        { op: "click", role: "button", name: "Log In", exact: true },
        { op: "see", role: "heading", name: "Accounts Overview", exact: false },
      ],
    },
    {
      id: "A2",
      text: "Choose SAVINGS in CHECKING SAVINGS [type].",
      keep: true,
      do: [{ op: "choose", testId: "type", testAttr: "id", value: "SAVINGS" }],
    },
    {
      id: "S13",
      text: "Click the FIND TRANSACTIONS button [findById].",
      keep: true,
      do: [{ op: "click", testId: "findById", testAttr: "id" }],
    },
  ],
};

test("named fields and ids become native PAD browser actions", () => {
  const { text, notes } = buildPadFlow(native, { id: "12926" });
  assert.match(text, /WebAutomation\.LaunchChrome\.LaunchChrome Url: \$'''https:\/\/parabank\.parasoft\.com\/parabank\/index\.htm'''/);
  assert.match(text, /PopulateTextField\.PopulateTextField .* Control: \$'''\[name="username"\]''' .* Text: QA_USER_ID_12926/);
  assert.match(text, /PopulateTextField\.PopulateTextField .* Control: \$'''\[name="password"\]\[type="password"\]''' .* Text: QA_PASSWORD_12926/);
  assert.match(text, /SetDropDownListValue\.SetDropDownListValueByName .* Control: \$'''\[id="type"\]''' .* OptionNames: Choice/);
  assert.match(text, /WebAutomation\.Click\.Click .* Control: \$'''\[id="findById"\]'''/);
  assert.match(text, /WaitForWebPageContent\.WebPageToContainText BrowserInstance: Browser Text: \$'''Accounts Overview'''/);
  assert.match(text, /GetEnvironmentVariable\.GetEnvironmentVariable Name: \$'''QA_USER_ID_12926'''/);
  assert.doesNotMatch(text, /qb12926a|bridge12926/);
  assert.equal(notes.some(note => /JavaScript/.test(note)), true);
});

test("a label with no id uses page JavaScript, not Playwright", () => {
  const { text } = buildPadFlow({
    steps: [{
      text: "Click the Get started link.",
      keep: true,
      do: [
        { op: "open", url: "https://playwright.dev/" },
        { op: "click", role: "link", name: "Get started", exact: true },
        { op: "see", role: "link", name: "Get started", exact: true },
      ],
    }],
  });
  assert.match(text, /ExecuteJavascript/);
  assert.match(text, /Get started/);
  assert.doesNotMatch(text, /@playwright\/test|npx playwright|Run Python|Run PowerShell/i);
  assert.match(text, /WaitForWebPageContent\.WebPageToContainText BrowserInstance: Browser Text: \$'''Get started'''/);
});

test("a unique screen id turns a labeled click into a native PAD click", () => {
  const folder = tempFolder("pbi-55");
  write(folder, "screens.json", `${JSON.stringify({
    screens: [{ url: "https://example.test/", controls: [{ role: "button", name: "Save", testId: "save", testAttr: "id" }] }],
  }, null, 2)}\n`);
  write(folder, "steps.json", `${JSON.stringify({
    steps: [{
      text: "Click the Save button.",
      keep: true,
      do: [
        { op: "open", url: "https://example.test/" },
        { op: "click", role: "button", name: "Save", exact: true },
      ],
    }],
  }, null, 2)}\n`);
  const written = writePadFlow(folder);
  assert.match(written.text, /WebAutomation\.Click\.Click .* Control: \$'''\[id="save"\]'''/);
  assert.doesNotMatch(written.text, /ExecuteJavascript/);
});

test("close-tab steps stay in the PAD flow without an unsupported action", () => {
  const { text, notes } = buildPadFlow({
    steps: [
      { text: "Open https://example.test/.", keep: true, do: [{ op: "open", url: "https://example.test/" }] },
      { text: "Close the new browser tab.", keep: true, do: [{ op: "closeTab", which: "new" }] },
      { text: "Close the original browser tab.", keep: true, do: [{ op: "closeTab", which: "original" }] },
    ],
  });
  assert.doesNotMatch(text, /Unsupported action/);
  assert.equal(notes.some(note => /does not cover/.test(note)), false);
});

test("writePadFlow saves a robin file and keeps secrets out", () => {
  const folder = tempFolder("pbi-12926");
  write(folder, "steps.json", `${JSON.stringify(native, null, 2)}\n`);
  const written = writePadFlow(folder, ["super-secret-value"]);
  const file = path.join(folder, "12926.robin");
  assert.equal(written.path, file);
  const text = fs.readFileSync(file, "utf8");
  assert.match(text, /PBI 12926/);
  assert.doesNotMatch(text, /super-secret-value/);
});
