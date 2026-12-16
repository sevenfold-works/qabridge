import assert from "node:assert/strict";
import test from "node:test";
import { testCaseCsv } from "../src/testcase-csv.js";

const rows = csv => csv.replace(/^\uFEFF/, "").trim().split("\r\n");

test("puts each expected result next to its step", () => {
  const csv = testCaseCsv({
    title: "Help pages",
    steps: ["Click the Register link.", "Go back.", "Click the Contact Us link."],
    expected: [
      { text: "Clicking the Contact Us link opens contact.htm" },
      { text: "Clicking the Register link opens register.htm" },
      { text: "Back returns home", step: 2 },
    ],
  });
  assert.deepEqual(rows(csv), [
    "ID,Work Item Type,Title,Test Step,Step Action,Step Expected",
    ",Test Case,Help pages,1,Click the Register link.,Clicking the Register link opens register.htm",
    ",,,2,Go back.,Back returns home",
    ",,,3,Click the Contact Us link.,Clicking the Contact Us link opens contact.htm",
  ]);
});

test("adds preconditions as step 1 and quotes commas, quotes and formulas", () => {
  const csv = testCaseCsv({
    title: 'Say "hi", then leave',
    preconditions: "Signed out",
    steps: ["Enter =SUM(A1) in the box."],
    expected: [{ text: "Shows 1, 2" }],
  });
  assert.deepEqual(rows(csv), [
    "ID,Work Item Type,Title,Test Step,Step Action,Step Expected",
    ',Test Case,"Say ""hi"", then leave",1,Precondition: Signed out,',
    ',,,2,Enter =SUM(A1) in the box.,"Shows 1, 2"',
  ]);
  assert.match(testCaseCsv({ title: "x", steps: ["-1"], expected: [] }), /,'-1,/);
});

test("unmatched results go on the last step", () => {
  const csv = testCaseCsv({ title: "t", steps: ["Click the A link.", "Click the B link."], expected: [{ text: "Something else" }] });
  assert.equal(rows(csv)[2], ",,,2,Click the B link.,Something else");
});
