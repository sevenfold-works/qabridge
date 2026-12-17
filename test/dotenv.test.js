import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listRunValues, loadRunValues, loginEnvForPbi, parseRunValues, saveRunValues } from "../src/dotenv.js";

test("reads quoted run values and ignores everything else", () => {
  const found = parseRunValues([
    "# comment",
    "PATH=/usr/bin",
    "export QA_USER_ID=ada@example.test",
    'QA_PASSWORD="dummy-\'$-password"',
    "QA_NOTE=a value",
  ].join("\n"));
  assert.equal(found.get("QA_USER_ID"), "ada@example.test");
  assert.equal(found.get("QA_PASSWORD"), "dummy-'$-password");
  assert.equal(found.get("QA_NOTE"), "a value");
  assert.equal(found.has("PATH"), false);
});

test("a saved list keeps other lines, updates the live values, and stays private", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-env-"));
  const file = path.join(dir, ".env");
  fs.writeFileSync(file, "AZURE_DEVOPS_READ_PAT=keep-me\nQA_USER_ID=old\n");
  const env = { QA_USER_ID: "from-shell", QA_EXTRA: "gone" };
  loadRunValues(file, env);
  assert.equal(env.QA_USER_ID, "from-shell");
  const listed = saveRunValues(file, env, [
    { name: "QA_USER_ID", value: "ada@example.test" },
    { name: "QA_PASSWORD", value: "dummy-'$-password" },
    { name: "QA_NOTE", value: "" },
  ]);
  const text = fs.readFileSync(file, "utf8");
  assert.match(text, /AZURE_DEVOPS_READ_PAT=keep-me/);
  assert.match(text, /QA_USER_ID=ada@example\.test/);
  assert.match(text, /QA_PASSWORD="dummy-'\$\-password"/);
  assert.equal(text.includes("old"), false);
  assert.equal(env.QA_EXTRA, undefined);
  assert.equal(env.QA_PASSWORD, "dummy-'$-password");
  assert.deepEqual(listed.map(item => item.name), ["QA_USER_ID", "QA_PASSWORD"]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test("a bad name or a line break is refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-env-"));
  const file = path.join(dir, ".env");
  assert.throws(() => saveRunValues(file, {}, [{ name: "PATH", value: "/tmp" }]), /QA_USER_ID/);
  assert.throws(() => saveRunValues(file, {}, [{ name: "QA_USER_ID", value: "a\nb" }]), /line break/);
  assert.equal(fs.existsSync(file), false);
});

test("a PBI gets its own sign-in names and does not replace another PBI", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-env-"));
  const file = path.join(dir, ".env");
  const env = { QA_USER_ID: "shared-user", QA_PASSWORD: "shared-pass", QA_USER_ID_12926: "old-user", QA_PASSWORD_12926: "old-pass" };
  const listed = listRunValues(env, "7900");
  assert.deepEqual(listed.map(item => item.name), ["QA_USER_ID_7900", "QA_PASSWORD_7900"]);
  assert.equal(listed.every(item => item.locked), true);
  saveRunValues(file, env, [
    { name: "QA_USER_ID_7900", value: "new-user" },
    { name: "QA_PASSWORD_7900", value: "new-pass" },
  ], { keepOthers: true });
  assert.equal(env.QA_USER_ID, "shared-user");
  assert.equal(env.QA_USER_ID_12926, "old-user");
  assert.equal(env.QA_PASSWORD_12926, "old-pass");
  assert.equal(env.QA_USER_ID_7900, "new-user");
  const run = loginEnvForPbi(env, "7900");
  assert.equal(run.QA_USER_ID, "new-user");
  assert.equal(run.QA_PASSWORD, "new-pass");
  assert.equal(loginEnvForPbi(env, "2222").QA_USER_ID, "shared-user");
  assert.throws(() => saveRunValues(file, env, [{ name: "QAS_USER_ID", value: "nope" }], { keepOthers: true }), /QA_/);
});

test("the two sign-in names are listed even when unset", () => {
  assert.deepEqual(listRunValues({}).map(item => item.name), ["QA_USER_ID", "QA_PASSWORD"]);
});
