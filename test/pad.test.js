import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildPadFlow, parseQabridgeMarks, writePadFlow } from "../src/pad.js";
import { tempFolder, write } from "../src/support.js";

function pbiFolder(parent, id) {
  const folder = path.join(parent, "pbi", `pbi-${id}`);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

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
  assert.match(text, /WebAutomation\.PressButton\.PressButton .* Control: \$'''\[id="findById"\]'''/);
  assert.match(text, /PressButton\.PressButton .* Control: \$'''input\[value="Log In"\]'''/);
  assert.match(text, /WaitForWebPageContent\.WebPageToContainText BrowserInstance: Browser Text: \$'''Accounts Overview'''/);
  assert.match(text, /GetEnvironmentVariable\.GetEnvironmentVariable Name: \$'''QA_USER_ID_12926'''/);
  assert.match(text, /EmulateTyping: True/);
  assert.doesNotMatch(text, /ExecuteJavascript|qb12926a|bridge12926/);
  assert.equal(notes.some(note => /JavaScript/.test(note)), false);
});

test("a label with no id uses a native PAD click, not JavaScript", () => {
  const { text } = buildPadFlow({
    steps: [{
      text: "Click the Get started link.",
      keep: true,
      lands: { url: "https://playwright.dev/docs/intro" },
      do: [
        { op: "open", url: "https://playwright.dev/" },
        { op: "click", role: "link", name: "Get started", exact: true },
        { op: "see", role: "link", name: "Get started", exact: true },
      ],
    }],
  });
  assert.match(text, /WebAutomation\.Click\.Click .* Control: \$'''a\[href\*="\/docs\/intro"\]'''/);
  assert.match(text, /Get started/);
  assert.doesNotMatch(text, /:contains\(|ExecuteJavascript|@playwright\/test|npx playwright|Run Python|Run PowerShell/i);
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
  const subflow = fs.readFileSync(path.join(folder, "PBI55.robin"), "utf8");
  assert.match(written.text, /CALL PBI55/);
  assert.match(subflow, /WebAutomation\.PressButton\.PressButton .* Control: \$'''\[id="save"\]'''/);
  assert.match(subflow, /# Press button on web page. Press Save/);
  assert.doesNotMatch(subflow, /ExecuteJavascript/);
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
  assert.match(text, /CALL SignIn/);
  assert.match(text, /LOOP LoopIndex FROM 0 TO TestData\.RowsCount - 1 STEP 1/);
  assert.match(text, /SET UserID TO \$''''''/);
  assert.match(text, /SET Password TO \$''''''/);
  assert.match(text, /SET ExcelFilePath TO \$''''''/);
  assert.match(text, /Provider=Microsoft\.ACE\.OLEDB\.12\.0;Data Source=%ExcelFilePath%/);
  assert.match(text, /Database\.Connect\.Connect ConnectionString: ExcelConnectionString Connection=> ExcelConnection/);
  assert.match(text, /SELECT \* FROM \[%DataTable%\]/);
  assert.match(text, /Connection: ExcelConnection Statement: \$'''SELECT/);
  assert.match(text, /Database\.Close Connection: ExcelConnection/);
  assert.doesNotMatch(text, /Excel\.LaunchExcel|Excel\.WriteToExcel|Excel\.CloseExcel|WriteToResultDataTable|super-secret-value/);
  const shared = fs.readFileSync(path.join(path.dirname(folder), "common", "SignIn.robin"), "utf8");
  assert.match(shared, /LaunchChrome/);
  assert.match(shared, /Text: UserID/);
  assert.match(shared, /Populate text field on web page/);
  assert.match(shared, /PressButton\.PressButton/);
  assert.match(shared, /GetDetailsOfWebPage .* DetailsType: WebAutomation\.DetailsType\.Text Details=> PageText/);
  assert.match(shared, /UPDATE \[%ResultSheet%\] SET \[TestResult\] = \\'%TestResult%\\'/);
  assert.match(shared, /WHERE \[ValidationStep\] = \\'%ValidationStep%\\'/);
  assert.doesNotMatch(shared, /ExecuteJavascript|WriteToResultDataTable|Excel\.WriteToExcel|:contains\(|super-secret-value|qb12926a|bridge12926/);
  assert.equal(fs.existsSync(path.join(path.dirname(folder), "common", "WriteToResultDataTable.robin")), false);
  const book = fs.readFileSync(path.join(folder, "12926.xlsx"));
  assert.equal(book.subarray(0, 2).toString(), "PK");
  const bookText = book.toString("utf8");
  assert.match(bookText, /DataTable/);
  assert.match(bookText, /Results/);
  assert.match(bookText, /ValidationStep/);
  assert.match(bookText, /Verification/);
  assert.match(bookText, /TestResult/);
  assert.match(bookText, /DateModified/);
  assert.match(bookText, /Step1/);
  assert.match(bookText, /SAVINGS/);
  const caseFlow = fs.readFileSync(path.join(folder, "PBI12926.robin"), "utf8");
  assert.doesNotMatch(caseFlow, /LaunchChrome/);
});

test("a logout that returns to the start page does not click the start href", () => {
  const { text } = buildPadFlow({
    startUrl: "https://parabank.parasoft.com/parabank/index.htm",
    steps: [{
      text: "Click the Log Out link.",
      keep: true,
      url: "https://parabank.parasoft.com/parabank/findtrans.htm",
      lands: { url: "https://parabank.parasoft.com/parabank/index.htm" },
      do: [{ op: "click", role: "link", name: "Log Out", exact: true }],
    }],
  }, { launchedAlready: true, startUrlVar: false });
  assert.doesNotMatch(text, /a\[href\*="\/parabank\/index\.htm"\]|:contains\(/);
  assert.match(text, /Recapture this UI element in PAD/);
});

test("a recorded link href becomes a PAD click selector", () => {
  const folder = tempFolder("pbi-77");
  write(folder, "screens.json", `${JSON.stringify({
    screens: [{ url: "https://example.test/home", controls: [{ role: "link", name: "PSO Student List", href: "/exitingstudentlist" }] }],
  }, null, 2)}\n`);
  write(folder, "steps.json", `${JSON.stringify({
    steps: [
      { text: "Open https://example.test/home.", keep: true, do: [{ op: "open", url: "https://example.test/home" }] },
      { text: "Click the PSO Student List link.", keep: true, do: [{ op: "click", role: "link", name: "PSO Student List", exact: true }] },
    ],
  }, null, 2)}\n`);
  writePadFlow(folder);
  const subflow = fs.readFileSync(path.join(folder, "PBI77.robin"), "utf8");
  assert.match(subflow, /a\[href\*="\/exitingstudentlist"\]/);
  assert.doesNotMatch(subflow, /:contains\(/);
});

test("a later PBI reuses the same shared login instead of writing it again", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const first = pbiFolder(parent, "1");
  const second = pbiFolder(parent, "2");
  write(first, "steps.json", `${JSON.stringify(native, null, 2)}\n`);
  write(second, "steps.json", `${JSON.stringify({
    ...native,
    steps: [
      ...native.steps,
      { id: "S20", text: "Click the Log Out link.", keep: true, lands: { url: "https://parabank.parasoft.com/parabank/logout.htm" }, do: [{ op: "click", role: "link", name: "Log Out", exact: true, href: "/parabank/logout.htm" }] },
    ],
  }, null, 2)}\n`);
  writePadFlow(first);
  const signIn = path.join(parent, "common", "SignIn.robin");
  const before = fs.readFileSync(signIn, "utf8");
  const written = writePadFlow(second);
  assert.equal(fs.readFileSync(signIn, "utf8"), before);
  assert.match(written.text, /CALL SignIn/);
  assert.match(written.text, /already generated/);
  assert.match(written.text, /CALL SignOut/);
  assert.doesNotMatch(written.text, /PopulateTextField/);
  const signOut = fs.readFileSync(path.join(parent, "common", "SignOut.robin"), "utf8");
  assert.match(signOut, /SET ValidationStep TO \$'''Step7'''/);
  assert.match(signOut, /a\[href\*="\/parabank\/logout\.htm"\]/);
  assert.doesNotMatch(signOut, /LaunchChrome|:contains\(/);
  assert.doesNotMatch(signOut, /SET ValidationStep TO \$'''Step1'''/);
  assert.ok(fs.existsSync(path.join(parent, "common", "SignOut.robin")));
});

test("a different sign-in page writes a second shared login", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const first = pbiFolder(parent, "1");
  const second = pbiFolder(parent, "2");
  write(first, "steps.json", `${JSON.stringify(native, null, 2)}\n`);
  const other = {
    ...native,
    steps: native.steps.map(step => step.id !== "S1" ? step : {
      ...step,
      do: [{ op: "open", url: "https://other.example.test/login" }],
    }),
  };
  write(second, "steps.json", `${JSON.stringify(other, null, 2)}\n`);
  writePadFlow(first);
  const written = writePadFlow(second);
  const names = fs.readdirSync(path.join(parent, "common")).filter(name => name.endsWith(".robin"));
  assert.equal(names.includes("SignIn.robin"), true);
  assert.equal(names.some(name => /^SignIn_[0-9a-f]+\.robin$/.test(name)), true);
  assert.match(written.text, /CALL SignIn_/);
});

test("QABridge markers are case insensitive and ignore ordinary headings", () => {
  const marks = parseQabridgeMarks(`
## End
[[qabridge:define <signin>]]
Enter the user id in Username.
[[QABRIDGE:END]]
[[QABridge:Reuse <SignIn>]]
`);
  assert.deepEqual(marks.defines.map(item => item.name), ["SignIn"]);
  assert.deepEqual(marks.reuses.map(item => item.name), ["SignIn"]);
  assert.equal(parseQabridgeMarks("##Reuseable <signin>\n##End").defines.length, 0);
});

test("brace names are parameters and dollar placeholders stay credentials", () => {
  const marks = parseQabridgeMarks(`
[[QABridge:Define Transfer]]
Enter {Amount} in Amount.
Choose {AccountType} in Account type.
Enter \${QA_USER_ID} in Username.
[[QABridge:End]]
[[QABridge:Reuse Transfer]]
{Amount} = 250
{accounttype} = SAVINGS
[[QABridge:End]]
`);
  assert.deepEqual(marks.defines[0].params, ["Amount", "AccountType"]);
  assert.deepEqual(marks.reuses[0].values, { Amount: "250", AccountType: "SAVINGS" });
});

test("a later PBI can reuse a named block with parameters", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const first = pbiFolder(parent, "1");
  const second = pbiFolder(parent, "2");
  const transfer = (amount) => ({
    clickDelayMs: 0,
    steps: [
      { text: "Open https://example.test/transfer.", keep: true, do: [{ op: "open", url: "https://example.test/transfer" }] },
      { text: "Click the Transfer Funds link.", keep: true, do: [{ op: "click", testId: "transfer", testAttr: "id" }] },
      { text: `Enter ${amount} in Amount.`, keep: true, do: [{ op: "fill", testId: "amount", testAttr: "id", value: amount }] },
      { text: "Click the Transfer button.", keep: true, do: [{ op: "click", testId: "go", testAttr: "id" }] },
    ],
  });
  write(first, "pbi.txt", `[[QABridge:Define Transfer]]
Click the Transfer Funds link.
Enter {Amount} in Amount.
Click the Transfer button.
[[QABridge:End]]
`);
  write(first, "steps.json", `${JSON.stringify(transfer("100"), null, 2)}\n`);
  write(second, "pbi.txt", `[[QABridge:Reuse Transfer]]
{Amount} = 250
[[QABridge:End]]
`);
  write(second, "steps.json", `${JSON.stringify(transfer("250"), null, 2)}\n`);
  writePadFlow(first);
  const shared = fs.readFileSync(path.join(parent, "common", "Transfer.robin"), "utf8");
  assert.match(shared, /Text: Amount/);
  assert.doesNotMatch(shared, /Text: \$'''100'''/);
  const written = writePadFlow(second);
  assert.equal(fs.readFileSync(path.join(parent, "common", "Transfer.robin"), "utf8"), shared);
  assert.match(written.text, /SET Amount TO \$'''250'''/);
  assert.match(written.text, /CALL Transfer/);
  assert.doesNotMatch(written.text, /PopulateTextField/);
  const reader = fs.readFileSync(path.join(second, "ReadTestDataIntoVariables.robin"), "utf8");
  assert.match(reader, /SET Amount TO Row/);
});

test("a later PBI can reuse a named block with a QABridge marker", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const first = pbiFolder(parent, "1");
  const second = pbiFolder(parent, "2");
  write(first, "pbi.txt", `[[QABridge:Define SignIn]]
Open https://parabank.parasoft.com/parabank/index.htm.
Enter \${QA_USER_ID_12926} in username [username].
Enter \${QA_PASSWORD_12926} in password [password].
Click the Log In button.
[[QABridge:End]]
`);
  write(first, "steps.json", `${JSON.stringify(native, null, 2)}\n`);
  write(second, "pbi.txt", "[[qabridge:reuse <signin>]]\nClick the FIND TRANSACTIONS button.\n");
  write(second, "steps.json", `${JSON.stringify(native, null, 2)}\n`);
  writePadFlow(first);
  const signIn = path.join(parent, "common", "SignIn.robin");
  const before = fs.readFileSync(signIn, "utf8");
  const written = writePadFlow(second);
  assert.equal(fs.readFileSync(signIn, "utf8"), before);
  assert.match(written.text, /CALL SignIn/);
  assert.match(written.text, /already generated/);
  assert.match(written.text, /QABridge reusable markers/);
});
