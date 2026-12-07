import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pullWorkItem, pushResult } from "../src/ado.js";
import { main } from "../src/cli.js";
import { patFrom, readyTexts, tempFolder, write } from "../src/support.js";

const READ = "read-pat-value-should-not-leak";
const WRITE = "write-pat-value-should-not-leak";
const workItem = JSON.parse(fs.readFileSync(new URL("./fixtures/work-item.json", import.meta.url), "utf8"));

function fetchMock(handler) {
  const calls = [];
  const fetch = async (url, options) => {
    const call = {
      url,
      method: options.method,
      body: options.body,
      authorization: options.headers.Authorization,
    };
    calls.push(call);
    const result = handler(call, calls);
    return {
      status: result.status,
      ok: result.status >= 200 && result.status < 300,
      async text() {
        return result.json === undefined ? "" : JSON.stringify(result.json);
      },
    };
  };
  return { fetch, calls };
}

function localReady(name = "217369") {
  const folder = tempFolder(name);
  readyTexts(folder);
  write(folder, "case.md", "# Save an order\n\nPBI: 217369\n");
  write(folder, "result.txt", "PBI: 217369\nResult: passed\nA test was run for this PBI. This does not prove the business rule.\n");
  write(folder, `${name}.spec.ts`, "test('PBI 217369', async () => {});\n");
  return folder;
}

test("a work item with both HTML fields becomes two text files", async () => {
  const parent = tempFolder("pulls");
  const { fetch, calls } = fetchMock(() => ({ status: 200, json: workItem }));
  const logs = [];
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: { AZURE_DEVOPS_READ_PAT: READ, AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log: (line) => logs.push(line),
  });
  const destination = path.join(parent, "42");
  assert.match(fs.readFileSync(path.join(destination, "description.txt"), "utf8"), /save an order/i);
  assert.match(fs.readFileSync(path.join(destination, "acceptance-criteria.txt"), "utf8"), /order total is 10/i);
  assert.match(calls[0].url, /workitems\/42/);
  assert.match(calls[0].url, /api-version=7\.1/);
  assert.equal(calls[0].method, "GET");
  assert.equal(patFrom(calls[0].authorization), READ);
  assert.doesNotMatch(JSON.stringify(calls), new RegExp(WRITE));
  assert.doesNotMatch(logs.join("\n"), new RegExp(READ));
});

test("a 401 names the status and the work item and does not print the token", async () => {
  const parent = tempFolder("denied");
  const { fetch } = fetchMock(() => ({ status: 401, json: { message: `token ${READ}` } }));
  const logs = [];
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: { AZURE_DEVOPS_READ_PAT: READ },
    fetch,
    log: (line) => logs.push(line),
  });
  const text = logs.join("\n");
  assert.match(text, /401/);
  assert.match(text, /42/);
  assert.doesNotMatch(text, new RegExp(READ));
  assert.doesNotMatch(text, /Authorization/i);
  assert.equal(fs.existsSync(path.join(parent, "42", "description.txt")), false);
});

test("local text is left unchanged when a pull is also requested", async () => {
  const parent = tempFolder("keep");
  const destination = path.join(parent, "42");
  fs.mkdirSync(destination);
  write(destination, "description.txt", "local description\n");
  write(destination, "acceptance-criteria.txt", "local criteria\n");
  const before = fs.readFileSync(path.join(destination, "description.txt"));
  let called = false;
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: { AZURE_DEVOPS_READ_PAT: READ },
    fetch() {
      called = true;
      throw new Error("HTTP");
    },
    log() {},
  });
  assert.equal(called, false);
  assert.deepEqual(fs.readFileSync(path.join(destination, "description.txt")), before);
});

test("a blank description in the work item writes no text files", async () => {
  const parent = tempFolder("blank");
  const { fetch } = fetchMock(() => ({
    status: 200,
    json: {
      id: 42,
      fields: {
        "System.Description": "<p> </p>",
        "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>The order total is 10.</p>",
      },
    },
  }));
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: { AZURE_DEVOPS_READ_PAT: READ },
    fetch,
    log() {},
  });
  assert.equal(fs.existsSync(path.join(parent, "42", "description.txt")), false);
  assert.equal(fs.existsSync(path.join(parent, "42", "acceptance-criteria.txt")), false);
});

test("a work item with no acceptance criteria writes no handoff", async () => {
  const parent = tempFolder("no-ac");
  const { fetch } = fetchMock(() => ({
    status: 200,
    json: { id: 42, fields: { "System.Description": "<p>The user can save an order.</p>" } },
  }));
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: { AZURE_DEVOPS_READ_PAT: READ },
    fetch,
    log() {},
  });
  const destination = path.join(parent, "42");
  assert.equal(fs.existsSync(path.join(destination, "handoff.md")), false);
  assert.equal(fs.existsSync(path.join(destination, "description.txt")), false);
});

test("pull without the read variable makes no HTTP call", async () => {
  const parent = tempFolder("notoken");
  let called = false;
  await pullWorkItem({
    parent,
    org: "org",
    project: "proj",
    id: "42",
    env: {},
    fetch() {
      called = true;
      throw new Error("HTTP");
    },
    log() {},
  });
  assert.equal(called, false);
});

function cliReady(number = "217369") {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-cli-"));
  const folder = path.join(cwd, "pbi", `pbi-${number}`);
  fs.mkdirSync(folder, { recursive: true });
  readyTexts(folder);
  write(folder, "case.md", "# Save an order\n");
  write(folder, "result.txt", `PBI: ${number}\nResult: passed\nA test was run for this PBI. This does not prove the business rule.\n`);
  write(folder, `${number}.spec.ts`, "test('x', async () => {});\n");
  return { cwd, folder };
}

test("AE3 a finished local run without --push makes no HTTP call", async () => {
  const { cwd, folder } = cliReady();
  let called = false;
  const code = await main(["node", "qabridge", "217369"], {
    cwd,
    env: { AZURE_DEVOPS_READ_PAT: READ, AZURE_DEVOPS_WRITE_PAT: WRITE },
    log() {},
    fetch() {
      called = true;
      throw new Error("HTTP");
    },
  });
  assert.equal(code, 0);
  assert.equal(called, false);
  assert.equal(fs.existsSync(path.join(folder, "push.json")), false);
});

test("push without the write variable stops before HTTP and does not send the read token", async () => {
  const { cwd } = cliReady();
  let called = false;
  const logs = [];
  const code = await main(["node", "qabridge", "217369", "--push", "org", "proj", "3", "4"], {
    cwd,
    env: { AZURE_DEVOPS_READ_PAT: READ },
    log: (line) => logs.push(line),
    fetch() {
      called = true;
      throw new Error("HTTP");
    },
  });
  assert.equal(code, 1);
  assert.equal(called, false);
  assert.doesNotMatch(logs.join("\n"), new RegExp(READ));
});

function happyFetch() {
  return fetchMock((call) => {
    if (call.url.includes("/wit/workitems/")) return { status: 200, json: { id: 501 } };
    if (call.url.includes("/testplan/")) {
      return { status: 200, json: [{ workItem: { id: 501 }, pointAssignments: [{ id: 77 }] }] };
    }
    if (call.method === "POST" && call.url.includes("/test/runs?")) return { status: 200, json: { id: 900 } };
    if (call.url.includes("/results")) return { status: 200, json: { count: 1 } };
    if (call.method === "PATCH") return { status: 200, json: { id: 900, state: "Completed" } };
    return { status: 500, json: {} };
  });
}

test("a local folder can be pushed without a prior pull", async () => {
  const folder = localReady("local-push");
  const { fetch, calls } = happyFetch();
  const logs = [];
  const code = await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log: (line) => logs.push(line),
  });
  assert.equal(code.ok, true);
  assert.equal(calls.some((call) => call.method === "GET"), false);
  for (const call of calls) assert.equal(patFrom(call.authorization), WRITE);
  assert.deepEqual(
    calls.map((call) => call.method),
    ["POST", "POST", "POST", "POST", "PATCH"],
  );
  const record = JSON.parse(fs.readFileSync(path.join(folder, "push.json"), "utf8"));
  assert.equal(record.finished, true);
  assert.equal(record.testCaseId, 501);
  assert.equal(record.runId, 900);
  assert.equal(record.state, "Completed");
  const created = JSON.parse(calls[0].body);
  const blob = JSON.stringify(created);
  assert.match(blob, /Save an order/);
  assert.match(blob, /local-push/);
  assert.match(blob, /local-push\.spec\.ts/);
  assert.doesNotMatch(logs.join("\n"), new RegExp(WRITE));
});

test("push without a plan id does not create a plan", async () => {
  const folder = localReady();
  let called = false;
  const logs = [];
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: undefined,
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch() {
      called = true;
      throw new Error("HTTP");
    },
    log: (line) => logs.push(line),
  });
  assert.equal(called, false);
  assert.match(logs.join("\n"), /does not create a plan/i);
});

test("a suite add with no point id does not create a run", async () => {
  const folder = localReady("nopoint");
  const { fetch, calls } = fetchMock((call) => {
    if (call.url.includes("/wit/workitems/")) return { status: 200, json: { id: 501 } };
    return { status: 200, json: [{ workItem: { id: 501 } }] };
  });
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log() {},
  });
  assert.equal(calls.some((call) => call.url.includes("/test/runs")), false);
  const record = JSON.parse(fs.readFileSync(path.join(folder, "push.json"), "utf8"));
  assert.equal(record.testCaseId, 501);
  assert.equal(record.finished, false);
});

test("a 403 on run create stores the test case and a second push does not call again", async () => {
  const folder = localReady("denied-run");
  const resultBefore = fs.readFileSync(path.join(folder, "result.txt"), "utf8");
  const { fetch, calls } = fetchMock((call) => {
    if (call.url.includes("/wit/workitems/")) return { status: 200, json: { id: 501 } };
    if (call.url.includes("/testplan/")) {
      return { status: 200, json: [{ pointAssignments: [{ id: 77 }] }] };
    }
    return { status: 403, json: {} };
  });
  const logs = [];
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log: (line) => logs.push(line),
  });
  assert.equal(calls.some((call) => call.url.includes("/results")), false);
  assert.equal(calls.some((call) => call.method === "PATCH"), false);
  const record = JSON.parse(fs.readFileSync(path.join(folder, "push.json"), "utf8"));
  assert.equal(record.testCaseId, 501);
  assert.notEqual(record.finished, true);
  assert.equal(fs.readFileSync(path.join(folder, "result.txt"), "utf8"), resultBefore);
  assert.match(logs.join("\n"), /403/);
  assert.doesNotMatch(logs.join("\n"), new RegExp(WRITE));

  let again = false;
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch() {
      again = true;
      throw new Error("HTTP");
    },
    log() {},
  });
  assert.equal(again, false);
});

test("a failed completion does not say the point shows the outcome", async () => {
  const folder = localReady("open-run");
  const { fetch } = fetchMock((call) => {
    if (call.url.includes("/wit/workitems/")) return { status: 200, json: { id: 501 } };
    if (call.url.includes("/testplan/")) return { status: 200, json: [{ pointAssignments: [{ id: 77 }] }] };
    if (call.method === "POST" && call.url.includes("/test/runs?")) return { status: 200, json: { id: 900 } };
    if (call.url.includes("/results")) return { status: 200, json: {} };
    return { status: 500, json: {} };
  });
  const logs = [];
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log: (line) => logs.push(line),
  });
  const record = JSON.parse(fs.readFileSync(path.join(folder, "push.json"), "utf8"));
  assert.equal(record.runId, 900);
  assert.equal(record.state, "InProgress");
  assert.notEqual(record.finished, true);
  assert.doesNotMatch(logs.join("\n"), /point shows/i);
});

test("a 401 on create stores no test case id and a later push can try again", async () => {
  const folder = localReady("retry");
  let attempts = 0;
  const logs = [];
  const fetch = async (url, options) => {
    attempts += 1;
    if (attempts === 1) return { status: 401, ok: false, async text() { return ""; } };
    return { status: 401, ok: false, async text() { return ""; } };
  };
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log: (line) => logs.push(line),
  });
  const record = JSON.parse(fs.readFileSync(path.join(folder, "push.json"), "utf8"));
  assert.equal(record.testCaseId, undefined);
  assert.match(logs.join("\n"), /401/);
  assert.doesNotMatch(logs.join("\n"), new RegExp(WRITE));
  assert.doesNotMatch(logs.join("\n"), /Authorization/i);
  await pushResult({
    folder,
    org: "org",
    project: "proj",
    planId: "3",
    suiteId: "4",
    env: { AZURE_DEVOPS_WRITE_PAT: WRITE },
    fetch,
    log() {},
  });
  assert.equal(attempts, 2);
});
