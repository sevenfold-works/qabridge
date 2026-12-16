import fs from "node:fs";
import path from "node:path";
import { missingFields } from "./folder.js";
import { stripHtml } from "./html.js";
import { FILES, pbiId } from "./paths.js";

const API = "7.1";

function authHeader(pat) {
  return `Basic ${Buffer.from(`:${pat}`).toString("base64")}`;
}

export function safeMessage(status, detail) {
  return `${status} ${detail}`.replace(/authorization/gi, "header").trim();
}

async function callApi(fetchImpl, { method, url, pat, body, contentType }) {
  const headers = { Authorization: authHeader(pat) };
  if (contentType) headers["Content-Type"] = contentType;
  const response = await fetchImpl(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: response.status, ok: response.ok, json };
}

function fieldText(fields, key) {
  if (!fields || !Object.prototype.hasOwnProperty.call(fields, key)) return null;
  return stripHtml(fields[key]);
}

export async function pullWorkItem({ parent, destination, org, project, id, env, fetch: fetchImpl, log }) {
  const target = destination || path.join(parent, String(id));
  if (fs.existsSync(path.join(target, FILES.pbi)) || (fs.existsSync(target) && missingFields(target).length === 0)) {
    log("The folder already has local PBI files. Nothing was pulled.");
    return { ok: false, reason: "present", destination: target };
  }
  const pat = env.AZURE_DEVOPS_READ_PAT;
  if (!pat) {
    log("Set AZURE_DEVOPS_READ_PAT to pull a work item.");
    return { ok: false, reason: "no-token" };
  }
  const url =
    `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}` +
    `/_apis/wit/workitems/${encodeURIComponent(id)}` +
    `?fields=System.Title,System.Description,Microsoft.VSTS.Common.AcceptanceCriteria&api-version=${API}`;
  const response = await callApi(fetchImpl, { method: "GET", url, pat });
  if (!response.ok) {
    log(safeMessage(response.status, `for work item ${id}`));
    return { ok: false, reason: "http", status: response.status };
  }
  const fields = response.json?.fields || {};
  const description = fieldText(fields, "System.Description");
  const acceptance = fieldText(fields, "Microsoft.VSTS.Common.AcceptanceCriteria");
  if (description == null || description === "" || acceptance == null || acceptance === "") {
    const missing = [];
    if (description == null || description === "") missing.push("description");
    if (acceptance == null || acceptance === "") missing.push("acceptance criteria");
    log(`Missing: ${missing.join(" and ")}. Stopped.`);
    return { ok: false, reason: "gap" };
  }
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "description.txt"), `${description}\n`);
  fs.writeFileSync(path.join(target, "acceptance-criteria.txt"), `${acceptance}\n`);
  log(`Pulled work item ${id} into ${path.basename(target)}.`);
  return { ok: true, destination: target };
}

function pointIdFrom(json) {
  const rows = Array.isArray(json) ? json : json?.value || (json ? [json] : []);
  for (const row of rows) {
    const id = row?.pointAssignments?.[0]?.id;
    if (id != null) return id;
  }
  return null;
}

function outcomeOf(resultText) {
  const match = /Result:\s*(passed|failed)/i.exec(resultText || "");
  if (!match) return null;
  return match[1].toLowerCase() === "passed" ? "Passed" : "Failed";
}

function readPush(folder) {
  const file = path.join(folder, FILES.push);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writePush(folder, record) {
  fs.writeFileSync(path.join(folder, FILES.push), `${JSON.stringify(record, null, 2)}\n`);
}

export async function pushResult({ folder, org, project, planId, suiteId, env, fetch: fetchImpl, log }) {
  if (!org || !project || !planId || !suiteId) {
    log("A plan id and a suite id are required. This command does not create a plan.");
    return { ok: false, reason: "args" };
  }
  const resultPath = path.join(folder, FILES.result);
  if (!fs.existsSync(resultPath)) {
    log("There is no local run result to push.");
    return { ok: false, reason: "no-result" };
  }
  const existing = readPush(folder);
  if (existing?.testCaseId) {
    log(`Push stopped at ${existing.step}. Test case ${existing.testCaseId}.`);
    return { ok: false, reason: "already" };
  }
  const pat = env.AZURE_DEVOPS_WRITE_PAT;
  if (!pat) {
    log("Set AZURE_DEVOPS_WRITE_PAT to push.");
    return { ok: false, reason: "no-token" };
  }
  const outcome = outcomeOf(fs.readFileSync(resultPath, "utf8"));
  if (!outcome) {
    log("The local result is not pass or fail.");
    return { ok: false, reason: "bad-result" };
  }
  const id = pbiId(folder);
  const caseText = fs.existsSync(path.join(folder, FILES.caseFile))
    ? fs.readFileSync(path.join(folder, FILES.caseFile), "utf8")
    : "";
  const titleLine = caseText.split("\n").find((line) => line.startsWith("# ")) || `# PBI ${id}`;
  const title = titleLine.replace(/^#\s*/, "");
  const link = `https://dev.azure.com/${org}/${project}/_workitems/edit/${id}`;
  const specName = `${id}.spec.ts`;
  const base = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis`;
  const description = `${stripHtml(caseText)}\n\nPBI: ${link}\nAutomated test: ${specName}`;

  const created = await callApi(fetchImpl, {
    method: "POST",
    url: `${base}/wit/workitems/$Test%20Case?api-version=${API}`,
    pat,
    contentType: "application/json-patch+json",
    body: [
      { op: "add", path: "/fields/System.Title", value: title },
      { op: "add", path: "/fields/System.Description", value: description },
      { op: "add", path: "/fields/Microsoft.VSTS.TCM.AutomatedTestName", value: specName },
    ],
  });
  if (!created.ok || created.json?.id == null) {
    writePush(folder, { finished: false, step: "create", status: created.status });
    log(safeMessage(created.status, "creating the test case"));
    return { ok: false, reason: "create" };
  }
  const testCaseId = created.json.id;
  log(`Test case ${testCaseId}`);
  writePush(folder, { finished: false, step: "create", testCaseId, status: created.status });

  const added = await callApi(fetchImpl, {
    method: "POST",
    url: `${base}/testplan/Plans/${encodeURIComponent(planId)}/Suites/${encodeURIComponent(suiteId)}/TestCase?api-version=${API}`,
    pat,
    contentType: "application/json",
    body: [{ workItem: { id: testCaseId } }],
  });
  const pointId = pointIdFrom(added.json);
  if (!added.ok || pointId == null) {
    writePush(folder, {
      finished: false,
      step: "suite-add",
      testCaseId,
      status: added.status,
    });
    log(
      pointId == null && added.ok
        ? `Test case ${testCaseId} was not given a point. No run was created.`
        : safeMessage(added.status, `after test case ${testCaseId}`),
    );
    return { ok: false, reason: "suite" };
  }
  log(`Point ${pointId}`);
  writePush(folder, { finished: false, step: "suite-add", testCaseId, pointId, status: added.status });

  const run = await callApi(fetchImpl, {
    method: "POST",
    url: `${base}/test/runs?api-version=${API}`,
    pat,
    contentType: "application/json",
    body: {
      name: `PBI ${id}`,
      plan: { id: Number(planId) },
      pointIds: [pointId],
      automated: true,
    },
  });
  if (!run.ok || run.json?.id == null) {
    writePush(folder, { finished: false, step: "run-create", testCaseId, pointId, status: run.status });
    log(safeMessage(run.status, `after test case ${testCaseId}`));
    return { ok: false, reason: "run" };
  }
  const runId = run.json.id;
  log(`Run ${runId}`);
  writePush(folder, { finished: false, step: "run-create", testCaseId, pointId, runId, status: run.status });

  const posted = await callApi(fetchImpl, {
    method: "POST",
    url: `${base}/test/Runs/${encodeURIComponent(runId)}/results?api-version=${API}`,
    pat,
    contentType: "application/json",
    body: [
      {
        outcome,
        state: "Completed",
        testPoint: { id: pointId },
        testCase: { id: testCaseId },
      },
    ],
  });
  if (!posted.ok) {
    writePush(folder, {
      finished: false,
      step: "results",
      testCaseId,
      pointId,
      runId,
      status: posted.status,
    });
    log(safeMessage(posted.status, `for run ${runId}`));
    return { ok: false, reason: "results" };
  }

  const completed = await callApi(fetchImpl, {
    method: "PATCH",
    url: `${base}/test/runs/${encodeURIComponent(runId)}?api-version=${API}`,
    pat,
    contentType: "application/json",
    body: { state: "Completed" },
  });
  if (!completed.ok) {
    writePush(folder, {
      finished: false,
      step: "complete",
      testCaseId,
      pointId,
      runId,
      state: "InProgress",
      status: completed.status,
    });
    log(safeMessage(completed.status, `for run ${runId}`));
    return { ok: false, reason: "complete" };
  }
  writePush(folder, {
    finished: true,
    step: "complete",
    testCaseId,
    pointId,
    runId,
    state: "Completed",
    status: completed.status,
  });
  log(`Push finished. Test case ${testCaseId}. Run ${runId}. Completed.`);
  return { ok: true, testCaseId, runId };
}
