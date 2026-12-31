import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { commonDir, pbiId, robinFileName } from "./paths.js";
import { writePadWorkbook } from "./pad-xlsx.js";

export { robinFileName };

function robinString(value) {
  return `$'''${String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/%/g, "%%")}'''`;
}

function cssEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function withScreenIds(body, screens) {
  const pages = screens?.screens || [];
  const controls = pages.flatMap(page => page.controls || []);
  const enrich = (op) => {
    if (!op) return op;
    let next = op;
    if (!next.testId && next.role && next.name) {
      const hits = controls.filter(control => control.role === next.role && control.name === next.name && control.testId);
      const ids = [...new Set(hits.map(control => `${control.testAttr || ""}:${control.testId}`))];
      if (ids.length === 1) next = { ...next, testId: hits[0].testId, testAttr: hits[0].testAttr };
    }
    if (!next.href && next.role && next.name) {
      const hits = controls.filter(control => control.role === next.role && control.name === next.name && control.href);
      const hrefs = [...new Set(hits.map(control => control.href))];
      if (hrefs.length === 1) next = { ...next, href: hrefs[0] };
    }
    return next;
  };
  const steps = (body.steps || []).map(step => ({
    ...step,
    do: Array.isArray(step.do) ? step.do.map(enrich) : step.do,
  }));
  const after = Array.isArray(body.after) ? body.after.map(enrich) : body.after;
  const withHref = steps.map(step => ({
    ...step,
    do: Array.isArray(step.do) ? step.do.map(op => {
      if (op?.href || op?.role !== "link" || !op?.name) return op;
      const match = steps.find(other => other?.lands?.url && (
        (other.do || []).some(item => item.role === "link" && item.name === op.name)
        || new RegExp(`\\b${op.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(other.text || "")
      ));
      return match ? { ...op, href: match.lands.url } : op;
    }) : step.do,
  }));
  return { ...body, steps: withHref, ...(after ? { after } : {}) };
}

function cssSelector(op) {
  if (!op?.testId) return null;
  const id = cssEscape(op.testId);
  if (op.testAttr === "data-testid") return `[data-testid="${id}"]`;
  if (op.testAttr === "id") return `[id="${id}"]`;
  if (op.testAttr === "name") return `[name="${id}"]`;
  if (op.testAttr === "id-suffix") return `[id$="--${id}"]`;
  return `[data-test="${id}"]`;
}

function clickDelaySeconds(body) {
  const raw = body?.clickDelayMs;
  const ms = raw === undefined || raw === null || raw === "" ? 500 : Number(raw);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(10, Math.round(ms) / 1000);
}

const DEFINE_MARK = /^\s*\[\[\s*QABridge\s*:\s*(?:Define|Reusable|Reuseable)\s+<?([A-Za-z][A-Za-z0-9_]*)>?\s*\]\]\s*$/i;
const REUSE_MARK = /^\s*\[\[\s*QABridge\s*:\s*Reuse\s+<?([A-Za-z][A-Za-z0-9_]*)>?\s*\]\]\s*$/i;
const END_MARK = /^\s*\[\[\s*QABridge\s*:\s*End(?:\s+<?[A-Za-z][A-Za-z0-9_]*>?)?\s*\]\]\s*$/i;

export function isQabridgeMark(text) {
  const line = String(text || "").trim();
  return DEFINE_MARK.test(line) || REUSE_MARK.test(line) || END_MARK.test(line);
}

function blockName(raw) {
  const name = String(raw || "").replace(/[^A-Za-z0-9_]/g, "");
  if (/^sign[\s_-]*in$/i.test(name) || /^login$/i.test(name)) return "SignIn";
  if (/^sign[\s_-]*out$/i.test(name) || /^log[\s_-]*out$/i.test(name)) return "SignOut";
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : "";
}

function normalizeStep(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/^\s*\d+[\).\]]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function paramName(raw) {
  return String(raw || "").replace(/[^A-Za-z0-9_]/g, "");
}

function canonValues(values, params) {
  const out = {};
  for (const [key, value] of Object.entries(values || {})) {
    const hit = (params || []).find(name => name.toLowerCase() === key.toLowerCase());
    out[hit || key] = value;
  }
  return out;
}

export function paramsIn(text) {
  const names = [];
  const stripped = String(text || "").replace(/\$\{[^}]+\}/g, "");
  for (const match of stripped.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)) {
    const name = paramName(match[1]);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function sentenceRegex(sentence) {
  let source = normalizeStep(sentence);
  source = source.replace(/\$\{[^}]+\}/g, "§CRED§");
  source = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  source = source.replace(/§cred§/g, "\\$\\{[^}]+\\}");
  source = source.replace(/\\\{[a-z][a-z0-9_]*\\\}/g, "(.+)");
  return new RegExp(`^${source}$`);
}

function stepsMatch(stepText, sentence) {
  const a = normalizeStep(stepText);
  const b = normalizeStep(sentence);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  return sentenceRegex(sentence).test(a) || sentenceRegex(stepText).test(b);
}

function extractParams(sentence, stepText) {
  const names = paramsIn(sentence);
  if (!names.length) return {};
  let source = String(sentence || "").replace(/^\s*\d+[\).\]]\s*/, "").trim();
  source = source.replace(/\$\{[^}]+\}/g, "§CRED§");
  source = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  source = source.replace(/§CRED§/g, "\\$\\{[^}]+\\}");
  source = source.replace(/\\\{[A-Za-z][A-Za-z0-9_]*\\\}/g, "(.+)");
  const match = String(stepText || "").replace(/^\s*\d+[\).\]]\s*/, "").trim().match(new RegExp(`^${source}$`, "i"));
  if (!match) return {};
  const values = {};
  names.forEach((name, index) => {
    if (match[index + 1]) values[name] = match[index + 1];
  });
  return values;
}

function credentialValue(value) {
  const match = String(value || "").trim().match(/^\$\{(QA_(?:USER_ID|PASSWORD)(?:_\d{1,15})?)\}$/);
  return match ? match[1] : "";
}

export function parseQabridgeMarks(pbiText) {
  const defines = [];
  const reuses = [];
  let current = null;
  for (const line of String(pbiText || "").split(/\r?\n/)) {
    const define = line.match(DEFINE_MARK);
    const reuse = line.match(REUSE_MARK);
    if (define) {
      current = { kind: "define", name: blockName(define[1]), sentences: [], params: [] };
      if (current.name) defines.push(current);
      continue;
    }
    if (reuse) {
      const name = blockName(reuse[1]);
      current = name ? { kind: "reuse", name, values: {} } : null;
      if (current) reuses.push(current);
      continue;
    }
    if (END_MARK.test(line)) {
      current = null;
      continue;
    }
    if (!current || !line.trim() || isQabridgeMark(line)) continue;
    if (current.kind === "define") {
      current.sentences.push(line.trim());
      for (const name of paramsIn(line)) {
        if (!current.params.includes(name)) current.params.push(name);
      }
      continue;
    }
    const assign = line.match(/^\s*\{([A-Za-z][A-Za-z0-9_]*)\}\s*=\s*(.+?)\s*$/);
    if (assign) current.values[paramName(assign[1])] = assign[2].trim();
  }
  const known = defines.flatMap(item => item.params);
  for (const reuse of reuses) reuse.values = canonValues(reuse.values, known);
  return { defines, reuses };
}

function keptPlay(body) {
  const steps = Array.isArray(body?.steps) ? body.steps : [];
  const run = [];
  for (const step of steps) {
    if (!step || step.keep === false || !Array.isArray(step.do) || !step.do.length) continue;
    if (isQabridgeMark(step.text)) continue;
    run.push(step);
  }
  return run;
}

function loginNames(play) {
  const names = [];
  for (const step of play) {
    for (const op of step.do) {
      if (op.env && !names.includes(op.env)) names.push(op.env);
    }
  }
  return names;
}

function sharedEnv(name) {
  if (name.startsWith("QA_USER_ID_")) return "QA_USER_ID";
  if (name.startsWith("QA_PASSWORD_")) return "QA_PASSWORD";
  return null;
}

function varName(env) {
  return env.replace(/[^A-Za-z0-9_]/g, "_");
}

function fail(message) {
  return `FlowControl.ThrowCustomError CustomErrorCode: ${robinString("QABridge")} CustomErrorMessage: ${robinString(message)}`;
}

function padQuote(value) {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function hrefPath(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.startsWith("javascript:") || raw === "#") return "";
  try {
    const url = new URL(raw, "https://example.test");
    const path = url.pathname || "";
    return path && path !== "/" ? path : "";
  } catch {
    const path = raw.split("?")[0];
    return path.startsWith("/") && path !== "/" ? path : "";
  }
}

function padSelector(op, step, start) {
  const known = cssSelector(op);
  if (known) {
    if (op?.env?.includes("PASSWORD") && !known.includes("[type=")) return `${known}[type="password"]`;
    return known;
  }
  const landed = op?.role === "link" && step?.lands?.url && step.lands.url !== step.url
    ? hrefPath(step.lands.url)
    : "";
  const href = hrefPath(op?.href) || landed;
  if (op?.role === "link" && href && href !== hrefPath(start)) return `a[href*="${cssEscape(href)}"]`;
  const name = padQuote(op?.name || "");
  if (!name) return null;
  if (op.role === "button") return `input[value="${name}"]`;
  if (op.role === "textbox" || op.role === "searchbox") return `input[aria-label="${name}"]`;
  if (op.role === "combobox") return `select[aria-label="${name}"]`;
  if (op.role === "checkbox") return `input[type="checkbox"][aria-label="${name}"]`;
  if (op.role === "radio") return `input[type="radio"][aria-label="${name}"]`;
  return null;
}

function buttonFallbackSelector() {
  return null;
}

function nativeClick(selector, { double = false, dialog = null } = {}) {
  const clickType = double ? "WebAutomation.ClickType.DoubleClick" : "WebAutomation.ClickType.LeftClick";
  const common = `OffsetY: 0 WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser OffsetX: 0`;
  const tail = `ClickType: ${clickType} MousePositionRelativeToElement: WebAutomation.RectangleEdgePoint.MiddleCenter MouseClick: True`;
  if (dialog === "dismiss") return `WebAutomation.Click.ClickCloseDialog ${common} ${tail}`;
  if (dialog === "accept") return `WebAutomation.Click.ClickPressDialogButton ${common} DialogButton: ${robinString("OK")} ${tail}`;
  return `WebAutomation.Click.Click ${common} ${tail}`;
}

function nativePress(selector, { dialog = null } = {}) {
  if (dialog === "dismiss") return `WebAutomation.PressButton.PressButtonCloseDialog WaitForPageToLoadTimeout: 60 BrowserInstance: Browser Control: ${robinString(selector)}`;
  if (dialog === "accept") return `WebAutomation.PressButton.PressButtonPressDialogButton WaitForPageToLoadTimeout: 60 BrowserInstance: Browser Control: ${robinString(selector)} DialogButton: ${robinString("OK")}`;
  return `WebAutomation.PressButton.PressButton WaitForPageToLoadTimeout: 60 BrowserInstance: Browser Control: ${robinString(selector)}`;
}

function nativeFill(selector, textExpr) {
  return `WebAutomation.PopulateTextField.PopulateTextField WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser UnfocusAfterPopulate: True EmulateTyping: True Text: ${textExpr} Mode: WebAutomation.PopulateTextMode.Replace`;
}

function pageHasElement(selector) {
  return `IF (WebAutomation.IfWebPageContains.WebPageContainsElement BrowserInstance: Browser Control: ${robinString(selector)}) THEN`;
}

function waitForText(text) {
  return `WAIT (WebAutomation.WaitForWebPageContent.WebPageToContainText BrowserInstance: Browser Text: ${robinString(text)}) FOR 60`;
}

function waitForElement(selector) {
  return `WAIT (WebAutomation.WaitForWebPageContent.WebPageToContainElement BrowserInstance: Browser Control: ${robinString(selector)}) FOR 60`;
}

function readPageText() {
  return "WebAutomation.GetDetailsOfWebPage BrowserInstance: Browser DetailsType: WebAutomation.DetailsType.Text Details=> PageText";
}

function missingControl(op, action) {
  const label = op?.name || cssSelector(op) || "this control";
  return `# ${action} ${label}. Recapture this UI element in PAD if the selector misses.`;
}

function loadEnv(name) {
  const local = varName(name);
  const fallback = sharedEnv(name);
  const lines = [
    `SET ${local} TO ${robinString("")}`,
    `System.GetEnvironmentVariable.GetEnvironmentVariable Name: ${robinString(name)} Value=> ${local}`,
    "ON ERROR EnvironmentVariableNotFoundError",
    `    SET ${local} TO ${robinString("")}`,
    "ON ERROR",
    `    SET ${local} TO ${robinString("")}`,
    "END",
  ];
  if (fallback) {
    lines.push(
      `IF IsEmpty(${local}) THEN`,
      `    System.GetEnvironmentVariable.GetEnvironmentVariable Name: ${robinString(fallback)} Value=> ${local}`,
      "    ON ERROR EnvironmentVariableNotFoundError",
      `        SET ${local} TO ${robinString("")}`,
      "    ON ERROR",
      `        SET ${local} TO ${robinString("")}`,
      "    END",
      "END",
    );
  }
  lines.push(
    `IF IsEmpty(${local}) THEN`,
    `    ${fail(`Set ${name}${fallback ? ` or ${fallback}` : ""} before running this flow.`)}`,
    "END",
  );
  return lines;
}

function firstUrl(play) {
  for (const step of play) {
    for (const op of step.do) {
      if (op.op === "open" && op.url) return op.url;
    }
  }
  for (const step of play) {
    if (step.url) return step.url;
  }
  return null;
}

export function buildPadFlow(body, {
  id = "",
  play: givenPlay = null,
  header = null,
  launchedAlready = false,
  closeBrowser = true,
  loadLoginEnv = true,
  credentialVars = false,
  startUrlVar = false,
  includeAfter = true,
  stepOffset = 0,
  recordResults = false,
} = {}) {
  const play = givenPlay || keptPlay(body);
  const notes = [];
  if (!play.length) return { text: null, notes: ["No runnable steps."] };
  const start = body?.startUrl || firstUrl(play) || null;
  if (!start && !launchedAlready && !startUrlVar) return { text: null, notes: ["The steps do not open a page."] };

  const delay = clickDelaySeconds(body);
  const lines = header ? [...header] : [
    `# QABridge Power Automate Desktop flow${id ? ` for PBI ${id}` : ""}`,
    "# Paste this whole file into an empty desktop flow.",
    "# Browser steps use native PAD actions: Populate text field, Press button, Click link, Set drop-down list value, Wait for web page content, and Get details of web page.",
    "# Each UI element uses a PAD CSS selector such as [id=\"save\"] or a[href*=\"/docs/intro\"]. Recapture that UI element in PAD if the selector misses.",
    "# Sign-in values come from Windows environment variables. They are not stored in this file.",
    "",
  ];

  if (loadLoginEnv) {
    for (const name of loginNames(play)) lines.push(...loadEnv(name), "");
  }

  let launched = launchedAlready;
  let pendingDialog = null;

  const ensureBrowser = (url) => {
    const raw = String(url || "");
    const target = /^[A-Za-z][A-Za-z0-9_]*$/.test(raw) ? raw : (startUrlVar ? "StartUrl" : robinString(raw));
    if (launched) {
      lines.push(`WebAutomation.GoToWebPage.GoToWebPage BrowserInstance: Browser Url: ${target} WaitForPageToLoadTimeout: 60`);
      return;
    }
    lines.push(`WebAutomation.LaunchChrome.LaunchChrome Url: ${target} WindowState: WebAutomation.BrowserWindowState.Normal ClearCache: False ClearCookies: False WaitForPageToLoadTimeout: 60 Timeout: 60 BrowserInstance=> Browser`);
    launched = true;
  };

  const pauseClick = () => {
    if (delay) {
      lines.push("# Pause briefly before the click so the page can settle.");
      lines.push(`WAIT ${delay}`);
    }
  };

  for (const [index, step] of play.entries()) {
    lines.push(`# Step ${stepOffset + index + 1}. ${String(step.text || "").replace(/\r?\n/g, " ")}`);
    if (recordResults) {
      lines.push(`# Start this step as Pass. If a PAD action fails, the block below changes it to Fail.`);
      lines.push(`SET TestResult TO ${robinString("Pass")}`);
      lines.push(`BLOCK Step${stepOffset + index + 1}`);
      lines.push("ON BLOCK ERROR");
      lines.push(`    SET TestResult TO ${robinString("Fail")}`);
      lines.push("END");
    }
    const seenChecks = new Set();
    for (const op of step.do) {
      if (op.op === "open") {
        const url = op.param ? op.param : op.url;
        if (launched && (!url || url === start || op.param === "StartUrl" || url === "StartUrl")) {
          lines.push("# Sign-in already opened the browser. Do not launch Chrome again.");
          continue;
        }
        lines.push("# Open the page in Chrome. QA team: replace this with the recorded browser instance if needed.");
        ensureBrowser(url);
        continue;
      }
      if (!launched) {
        lines.push("# Open the starting page in Chrome before the first browser action.");
        ensureBrowser(start);
      }

      if (op.op === "wait") {
        const seconds = Math.max(0, Number(op.ms) || 0) / 1000;
        if (seconds) {
          lines.push(`# Wait ${seconds} seconds.`);
          lines.push(`WAIT ${seconds}`);
        }
        continue;
      }
      if (op.op === "back") {
        lines.push("# Go back to the previous page.");
        lines.push("WebAutomation.GoToWebPage.NavigateBack WaitForPageToLoadTimeout: 60 BrowserInstance: Browser");
        continue;
      }
      if (op.op === "forward") {
        lines.push("# Go forward to the next page.");
        lines.push("WebAutomation.GoToWebPage.NavigateForward WaitForPageToLoadTimeout: 60 BrowserInstance: Browser");
        continue;
      }
      if (op.op === "dialog") {
        pendingDialog = op.action === "dismiss" ? "dismiss" : "accept";
        continue;
      }
      if (op.op === "closeTab") {
        if (op.which === "new" && start) {
          lines.push("# Return PAD to the original tab after the extra tab is closed.");
          lines.push(`WebAutomation.LaunchChrome.AttachToChromeByUrl TargetDesktop: ${robinString("")} CommunicationMode: WebAutomation.BrowserCommunicationMethod.Extension TabUrl: ${robinString(start)} AttachTimeout: 10 MatchMode: WebAutomation.MatchMode.Mixed BrowserInstance=> Browser`);
        } else {
          lines.push("# Close-tab step kept for the QA team. Attach or close the matching browser tab in PAD if this run needs it.");
        }
        continue;
      }
      if (op.op === "press") {
        pauseClick();
        const key = String(op.key || "");
        const send = key.length === 1 ? key : `{${key}}`;
        lines.push(`# Press ${key || "the key"} on the page.`);
        lines.push(`MouseAndKeyboard.SendKeys.FocusAndSendKeys TextToSend: ${robinString(send)} DelayBetweenKeystrokes: 10 SendTextAsHardwareKeys: False`);
        continue;
      }
      if (op.op === "url") {
        lines.push("# Read the page address and fail the step if the expected path is missing.");
        lines.push("WebAutomation.GetDetailsOfWebPage BrowserInstance: Browser DetailsType: WebAutomation.DetailsType.URLAddress Details=> PageUrl");
        lines.push(`IF NOT(Contains(PageUrl, ${robinString(op.path || "")}, False)) THEN`);
        lines.push(`    ${fail(`The page address did not contain ${op.path || ""}.`)}`);
        lines.push("END");
        continue;
      }
      if (op.op === "see") {
        const selector = cssSelector(op);
        const key = selector || op.name || "";
        if (key && seenChecks.has(key)) continue;
        if (key) seenChecks.add(key);
        if (selector) {
          lines.push(`# Wait for web page content. Wait until the page shows the control ${selector}.`);
          lines.push(waitForElement(selector));
        } else if (op.name) {
          const wait = waitForText(op.name);
          if (lines.at(-1) !== wait) {
            lines.push(`# Wait for web page content. Wait for text '${op.name}' to appear on web page.`);
            lines.push(wait);
          }
        }
        if (recordResults && op.name) {
          lines.push("# Get details of web page. Get the Web page text and store it into PageText.");
          lines.push(readPageText());
          lines.push(`# If PageText does not contain ${op.name}, mark this step Fail.`);
          lines.push(`IF NOT(Contains(PageText, ${robinString(op.name)}, True)) THEN`);
          lines.push(`    SET TestResult TO ${robinString("Fail")}`);
          lines.push("END");
        }
        continue;
      }

      const selector = padSelector(op, step, start);
      if (op.op === "fill") {
        if (!op.param && (op.value === "<value>" || (op.value == null && !op.env))) {
          lines.push(fail(`Step ${index + 1} still needs a typed value.`));
          notes.push(`Step ${index + 1} still needs a typed value.`);
          continue;
        }
        const textExpr = op.param
          ? op.param
          : op.env
            ? (credentialVars ? (/PASSWORD/.test(op.env) ? "Password" : "UserID") : varName(op.env))
            : robinString(op.value ?? "");
        if (!selector) {
          lines.push(missingControl(op, "Populate text field"));
          notes.push(`Step ${index + 1} needs a recorded PAD UI element for the text field.`);
          continue;
        }
        const typed = op.param || (op.env ? (credentialVars ? (/PASSWORD/.test(op.env) ? "Password" : "UserID") : varName(op.env)) : "the typed value");
        lines.push(`# Populate text field on web page. Populate ${op.name || selector} with ${typed} using emulated typing.`);
        lines.push(nativeFill(selector, textExpr));
        continue;
      }
      if (op.op === "choose") {
        const listName = `Choice${index + 1}`;
        lines.push(`# Set variable. Keep the drop-down choice in ${listName}.`);
        lines.push(`SET ${listName} TO [${op.param || robinString(op.value || "")}]`);
        if (!selector) {
          lines.push(missingControl({ ...op, role: op.role || "combobox" }, "Set drop-down list value"));
          notes.push(`Step ${index + 1} needs a recorded PAD UI element for the drop-down list.`);
          continue;
        }
        lines.push(`# Set drop-down list value on web page. Select options ${op.name || selector}, in ${op.value || op.param || "the chosen value"}.`);
        lines.push(`WebAutomation.SetDropDownListValue.SetDropDownListValueByName UseRegularExpression: False WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser OptionNames: ${listName}`);
        continue;
      }
      if (op.op === "hover") {
        pauseClick();
        if (!selector) {
          lines.push(missingControl(op, "Hover mouse over element"));
          notes.push(`Step ${index + 1} needs a recorded PAD UI element for the hover.`);
          continue;
        }
        lines.push(`# Hover mouse over element on web page. Hover ${op.name || selector}.`);
        lines.push(`WebAutomation.HoverOverElement BrowserInstance: Browser Control: ${robinString(selector)} UseActualMouse: False`);
        continue;
      }
      if (op.op === "click" || op.op === "dblclick") {
        pauseClick();
        const dialog = pendingDialog;
        pendingDialog = null;
        if (!selector) {
          lines.push(missingControl(op, op.op === "dblclick" ? "Double-click" : "Click"));
          notes.push(`Step ${index + 1} needs a recorded PAD UI element for the click.`);
          continue;
        }
        if (op.role === "checkbox") {
          lines.push(`# Set check box state on web page. Check ${op.name || selector}.`);
          lines.push(`WebAutomation.SetCheckboxState.SetCheckboxState WaitForPageToLoadTimeout: 60 BrowserInstance: Browser Control: ${robinString(selector)} State: WebAutomation.CheckboxState.Checked`);
        } else if (op.role === "radio") {
          lines.push(`# Select radio button on web page. Select ${op.name || selector}.`);
          lines.push(`WebAutomation.SelectRadioButton.SelectRadioButton WaitForPageToLoadTimeout: 60 BrowserInstance: Browser Control: ${robinString(selector)}`);
        } else if ((op.role === "button" || (!op.role && /\bbutton\b/i.test(step.text || ""))) && op.op !== "dblclick") {
          const fallback = buttonFallbackSelector(op);
          lines.push(`# Press button on web page. Press ${op.name || selector}.`);
          if (fallback) {
            lines.push("# If the page uses an input button, press that. Otherwise press the button with this label.");
            lines.push(pageHasElement(selector));
            lines.push(`    ${nativePress(selector, { dialog })}`);
            lines.push("ELSE");
            lines.push(`    ${nativePress(fallback, { dialog })}`);
            lines.push("END");
          } else {
            lines.push(nativePress(selector, { dialog }));
          }
        } else {
          lines.push(`# Click link on web page. ${op.op === "dblclick" ? "Double-click" : "Click"} ${op.name || selector}.`);
          lines.push(nativeClick(selector, { double: op.op === "dblclick", dialog }));
        }
        if (dialog) notes.push(`Step ${index + 1} expected a browser dialog. Handle that dialog in PAD if the page shows one.`);
        if (op.newTab && step.lands?.url) {
          lines.push(`WebAutomation.LaunchChrome.AttachToChromeByUrl TargetDesktop: ${robinString("")} CommunicationMode: WebAutomation.BrowserCommunicationMethod.Extension TabUrl: ${robinString(step.lands.url)} AttachTimeout: 10 MatchMode: WebAutomation.MatchMode.Mixed BrowserInstance=> Browser`);
        } else if (op.newTab) {
          notes.push(`Step ${index + 1} opens a new tab. Attach PAD to that tab if the next action misses the page.`);
        }
        continue;
      }
      if (op.op === "drag") {
        pauseClick();
        lines.push(`# Drag ${op.name || "the control"} to ${op.toName || "the target"}. Record this drag in PAD. There is no pasteable native web drag action.`);
        notes.push(`Step ${index + 1} needs a recorded PAD drag.`);
        continue;
      }
      notes.push(`Step ${index + 1} has an action PAD conversion does not cover: ${op.op}.`);
      lines.push(`# Unsupported action: ${op.op}`);
    }
    if (recordResults) {
      lines.push("END");
      lines.push("# Update TestResult and DateModified on the Excel result sheet.");
      lines.push(`SET ValidationStep TO ${robinString(`Step${stepOffset + index + 1}`)}`);
      lines.push(updateResultStatement());
    }
    lines.push("");
  }

  if (includeAfter && Array.isArray(body?.after)) {
    lines.push("# Checks after the last step");
    for (const op of body.after) {
      if (op.op === "see" && op.name) {
        lines.push(`# Wait for web page content. Wait for text '${op.name}' to appear on web page.`);
        lines.push(waitForText(op.name));
      }
    }
    lines.push("");
  }

  if (closeBrowser && launched) {
    lines.push("# Close the browser that this flow opened.");
    lines.push("WebAutomation.CloseWebBrowser BrowserInstance: Browser");
  }
  return { text: `${lines.join("\n").replace(/\n{3,}/g, "\n\n")}\n`, notes };
}

function stepHas(step, test) {
  return (step.do || []).some(test);
}

function loginClick(step) {
  return stepHas(step, op => op.op === "click" && /log\s*in|sign\s*in/i.test(op.name || step.text || ""));
}

function logoutClick(step) {
  return stepHas(step, op => op.op === "click" && /log\s*out|sign\s*out/i.test(op.name || step.text || ""));
}

function findLogin(play) {
  const userAt = play.findIndex(step => stepHas(step, op => op.op === "fill" && /USER_ID/.test(op.env || "")));
  const passAt = play.findIndex(step => stepHas(step, op => op.op === "fill" && /PASSWORD/.test(op.env || "")));
  if (userAt < 0 || passAt < 0) return null;
  let clickAt = -1;
  for (let i = Math.max(userAt, passAt) + 1; i < play.length; i += 1) {
    if (loginClick(play[i]) || stepHas(play[i], op => op.op === "click")) {
      clickAt = i;
      break;
    }
  }
  if (clickAt < 0) return null;
  let from = Math.min(userAt, passAt);
  if (from > 0 && stepHas(play[from - 1], op => op.op === "open")) from -= 1;
  return { from, to: clickAt, kind: "SignIn" };
}

function findLogout(play, after = -1) {
  for (let i = play.length - 1; i > after; i -= 1) {
    if (logoutClick(play[i])) return { from: i, to: i, kind: "SignOut" };
  }
  return null;
}

function slicePlay(play, span) {
  return span ? play.slice(span.from, span.to + 1) : [];
}

function loginFingerprint(play, start) {
  const ops = play.flatMap(step => step.do || []).map(op => ({
    op: op.op,
    role: op.role || "",
    name: op.name || "",
    testId: op.testId || "",
    testAttr: op.testAttr || "",
    path: op.path || "",
  }));
  return createHash("sha256").update(JSON.stringify({ start, ops })).digest("hex").slice(0, 8);
}

function readCommonIndex(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(name => name.endsWith(".json"))
    .flatMap(name => {
      try { return [JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"))]; }
      catch { return []; }
    });
}

function fileReady(dir, name, file) {
  return Boolean(dir && fs.existsSync(path.join(dir, file || `${name}.robin`)));
}

function findNamed(index, name) {
  return index.find(item => String(item.name || "").toLowerCase() === String(name || "").toLowerCase()) || null;
}

function pickCommonName(index, kind, fingerprint, dir, wanted = "", reuseNamed = false) {
  if (wanted && reuseNamed) {
    const named = findNamed(index, wanted);
    if (named?.name && fileReady(dir, named.name, named.file)) {
      return { name: named.name, reused: true };
    }
    if (!index.some(item => String(item.name || "").toLowerCase() === wanted.toLowerCase())) {
      return { name: wanted, reused: false };
    }
  }
  const same = index.find(item => item.kind === kind && item.fingerprint === fingerprint);
  if (same?.name) {
    return { name: same.name, reused: fileReady(dir, same.name, same.file) };
  }
  if (wanted && !index.some(item => item.name === wanted)) return { name: wanted, reused: false };
  const base = wanted || kind;
  if (!index.some(item => item.name === base)) return { name: base, reused: false };
  return { name: `${base}_${fingerprint}`, reused: false };
}

function findSentenceSpan(play, sentences) {
  const wants = (sentences || []).map(normalizeStep).filter(Boolean);
  if (!wants.length) return null;
  let best = null;
  for (let i = 0; i < play.length; i += 1) {
    if (!wants.some(want => stepsMatch(play[i].text, want))) continue;
    let to = i;
    while (to + 1 < play.length && wants.some(want => stepsMatch(play[to + 1].text, want))) to += 1;
    if (!best || to - i > best.to - best.from) best = { from: i, to };
    i = to;
  }
  return best;
}

function spanTaken(spans, from, to) {
  return spans.some(span => !(to < span.from || from > span.to));
}

function playHasOpen(play) {
  return play.some(step => stepHas(step, op => op.op === "open"));
}

function emitMainStep(body, step, launched, stepOffset) {
  return buildPadFlow(body, {
    play: [step],
    header: [],
    launchedAlready: launched,
    closeBrowser: false,
    loadLoginEnv: false,
    includeAfter: false,
    stepOffset,
  });
}

function sharedHeader(name, params) {
  return [
    `# QABridge shared PAD flow ${name}`,
    "# Paste this body into a PAD subflow with this exact name.",
    `# Parameters: ${params.join(", ") || "none"}. The PBI flow sets them before CALL.`,
    "# UserID and Password are set at the top of Main. They are left blank for the QA team.",
    "",
  ];
}

function updateResultStatement() {
  return "Database.ExecuteSqlStatement.Execute Connection: ExcelConnection Statement: $'''UPDATE [%ResultSheet%] SET [TestResult] = \\'%TestResult%\\', [DateModified] = Now() WHERE [ValidationStep] = \\'%ValidationStep%\\'''' Timeout: 30 Result=> QueryResult";
}

function teamSetupLines() {
  return [
    "# Fill these before the first run. QABridge leaves them blank on purpose.",
    "# Excel workbook that holds the test rows and the result sheet.",
    `SET ExcelFilePath TO ${robinString("")}`,
    "# Result sheet name. Keep the $ at the end. The sheet should already have ValidationStep, TestResult, and DateModified.",
    `SET ResultSheet TO ${robinString("Results$")}`,
    "# Test-data sheet name. Keep the $ at the end. Replace DataTable$ with the real sheet name.",
    `SET DataTable TO ${robinString("DataTable$")}`,
    "# SQL Server connection string. Example shape: Provider=MSOLEDBSQL;Server=;Database=;Trusted_Connection=yes;",
    `SET SqlConnectionString TO ${robinString("")}`,
    "# Sign-in values. Leave blank here and type them in PAD, or replace these two lines.",
    `SET UserID TO ${robinString("")}`,
    `SET Password TO ${robinString("")}`,
    "",
    "# Open SQL connection to the Excel workbook with the ACE OLEDB provider.",
    "SET ExcelConnectionString TO $'''Provider=Microsoft.ACE.OLEDB.12.0;Data Source=%ExcelFilePath%;Extended Properties=\"Excel 12.0 Xml;HDR=YES\";'''",
    "Database.Connect.Connect ConnectionString: ExcelConnectionString Connection=> ExcelConnection",
    "",
    "# Open SQL connection to SQL Server.",
    "Database.Connect.Connect ConnectionString: SqlConnectionString Connection=> SQLConnection",
    "",
    "# Get the current date and time for DateModified.",
    "DateTime.GetCurrentDateTime.Local DateTimeFormat: DateTime.DateTimeFormat.DateAndTime CurrentDateTime=> CurrentDateTime",
    "# Convert that date to text.",
    `Text.ConvertDateTimeToText.FromCustomDateTime CustomFormat: ${robinString("MM/dd/yyyy hh:mm:ss tt")} DateTime: CurrentDateTime Result=> CurrentDateTimeText`,
    "",
    "# Read every test row from the Excel data sheet. If the sheet has no rows, the case will not run.",
    "Database.ExecuteSqlStatement.Execute Connection: ExcelConnection Statement: $'''SELECT * FROM [%DataTable%]''' Timeout: 30 Result=> TestData",
    "",
  ];
}

function readTestDataFlow(params) {
  const lines = [
    "# QABridge shared PAD flow ReadTestDataIntoVariables",
    "# Paste this body into a PAD subflow with this exact name.",
    "# Copy the current Excel data row into variables before the case steps run.",
    "",
    "# Keep the current row so later steps can read its columns.",
    "SET Row TO TestData[LoopIndex]",
  ];
  const names = [...new Set(params || [])].filter(name => !["StartUrl", "UserID", "Password", "UserId"].includes(name));
  if (!names.length) {
    lines.push("# QA team: add one Set variable for each column this case needs.");
    lines.push("# Example: SET Amount TO Row['Amount']");
  }
  for (const name of names) {
    lines.push(`# Read ${name} from the current Excel row. Rename the column if the sheet uses a different name.`);
    lines.push(`SET ${name} TO Row[${robinString(name)}]`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function pbiSubflowName(id, part) {
  return part > 1 ? `PBI${id}_${part}` : `PBI${id || "Case"}`;
}

function sharedParams(play) {
  const userEnv = loginNames(play).find(name => /USER_ID/.test(name));
  const passEnv = loginNames(play).find(name => /PASSWORD/.test(name));
  const opens = playHasOpen(play);
  const params = [];
  if (opens) params.push("StartUrl");
  if (userEnv || passEnv) params.push("UserID", "Password");
  return { userEnv, passEnv, opens, params, loginLike: Boolean(userEnv && passEnv) };
}

function emitCall(lines, item, start) {
  if (item.opens && !item.values?.StartUrl) {
    lines.push("# Set the starting address used by the shared subflow.");
    lines.push(`SET StartUrl TO ${robinString(start || "")}`);
  }
  for (const [name, value] of Object.entries(item.values || {})) {
    if (name === "UserID" || name === "Password" || name === "UserId") continue;
    lines.push(`# Set ${name} for the shared subflow.`);
    lines.push(`SET ${name} TO ${robinString(value)}`);
  }
  lines.push(`# Run the ${item.name} subflow.`);
  lines.push(`CALL ${item.name}`);
  lines.push("");
}

function bindParams(slice, sentences) {
  return slice.map((step, index) => {
    const sentence = sentences.find(line => stepsMatch(step.text, line)) || sentences[index] || "";
    const names = paramsIn(sentence);
    if (!names.length) return step;
    const param = names[0];
    return {
      ...step,
      do: (step.do || []).map(op => {
        if (op.op === "fill" || op.op === "choose" || op.op === "open") return { ...op, param };
        return op;
      }),
    };
  });
}

function valuesFromSteps(slice, sentences, given = {}) {
  const values = { ...given };
  for (const step of slice) {
    const sentence = sentences.find(line => stepsMatch(step.text, line));
    if (!sentence) continue;
    for (const [name, value] of Object.entries(extractParams(sentence, step.text))) {
      if (values[name] == null || values[name] === "") values[name] = value;
    }
    for (const op of step.do || []) {
      const names = paramsIn(sentence);
      if (names[0] && values[names[0]] == null && op.value) values[names[0]] = op.value;
    }
  }
  return values;
}

export function buildPadBundle(body, { id = "", folder = "", pbiText = "" } = {}) {
  const play = keptPlay(body);
  const start = firstUrl(play);
  const marks = parseQabridgeMarks(pbiText);
  const notes = [];
  const shared = [];
  const spans = [];
  const dir = folder ? commonDir(folder) : "";
  const index = dir ? readCommonIndex(dir) : [];
  const flowBody = { ...body, startUrl: start };

  const addSpan = (name, span, { reuse = false, sentences = [], named = false, values = {}, params = [] } = {}) => {
    if (!name) return;
    const from = span?.from ?? (name === "SignOut" ? play.length : 0);
    const to = span?.to ?? (span ? span.to : from - 1);
    if (span && spanTaken(spans, span.from, span.to)) return;
    const rawSlice = span ? slicePlay(play, span) : [];
    const saved = findNamed(index, name);
    const blockSentences = sentences.length ? sentences : (saved?.sentences || []);
    const slice = bindParams(rawSlice, blockSentences);
    const fingerprint = rawSlice.length ? loginFingerprint(rawSlice, start) : (saved?.fingerprint || "");
    const kind = name === "SignIn" || name === "SignOut" ? name : "Block";
    const picked = pickCommonName(index, kind, fingerprint, dir, named || reuse ? name : "", reuse);
    const reuseFile = reuse && fileReady(dir, picked.name, `${picked.name}.robin`);
    const info = sharedParams(rawSlice);
    const namedParams = [...new Set([...(params.length ? params : []), ...(saved?.params || []), ...blockSentences.flatMap(paramsIn), ...info.params])];
    if (!rawSlice.length && saved?.params?.includes("StartUrl")) info.opens = true;
    if (!rawSlice.length && (saved?.params?.includes("UserID") || saved?.params?.includes("UserId") || name === "SignIn")) {
      info.userEnv = info.userEnv || "QA_USER_ID";
      info.passEnv = info.passEnv || "QA_PASSWORD";
    }
    const callValues = canonValues(valuesFromSteps(rawSlice, blockSentences, values), namedParams);
    const built = reuseFile || !slice.length ? null : buildPadFlow(flowBody, {
      play: slice,
      header: sharedHeader(picked.name, namedParams),
      closeBrowser: false,
      loadLoginEnv: false,
      credentialVars: info.loginLike,
      startUrlVar: info.opens && !slice.some(step => (step.do || []).some(op => op.param === "StartUrl")),
      launchedAlready: !info.opens,
      includeAfter: false,
      recordResults: true,
      stepOffset: from,
    });
    const item = {
      name: picked.name,
      kind,
      fingerprint: fingerprint || saved?.fingerprint || "",
      reused: Boolean(reuseFile || picked.reused),
      params: namedParams,
      text: built?.text || null,
      file: `${picked.name}.robin`,
      sentences: blockSentences,
      values: callValues,
      userEnv: info.userEnv,
      passEnv: info.passEnv,
      opens: info.opens,
      from,
      to,
      insertOnly: !span,
    };
    shared.push(item);
    spans.push(item);
    if (built?.notes) notes.push(...built.notes);
  };

  for (const def of marks.defines) {
    const span = findSentenceSpan(play, def.sentences)
      || (def.name === "SignIn" ? findLogin(play) : null)
      || (def.name === "SignOut" ? findLogout(play) : null);
    addSpan(def.name, span, { sentences: def.sentences, named: true, params: def.params });
  }
  for (const reuse of marks.reuses) {
    const name = reuse.name;
    if (spans.some(span => span.name.toLowerCase() === name.toLowerCase())) continue;
    const saved = findNamed(index, name);
    const span = findSentenceSpan(play, saved?.sentences || [])
      || (name === "SignIn" ? findLogin(play) : null)
      || (name === "SignOut" ? findLogout(play) : null);
    addSpan(name, span, { reuse: true, named: true, sentences: saved?.sentences || [], values: reuse.values, params: saved?.params || [] });
  }

  const login = findLogin(play);
  const logout = findLogout(play, login?.to ?? -1);
  if (login && !spanTaken(spans, login.from, login.to)) addSpan("SignIn", login);
  if (logout && !spanTaken(spans, logout.from, logout.to)) addSpan("SignOut", logout);

  if (!play.length) {
    const built = buildPadFlow(body, { id });
    return { ...built, shared: [], main: built.text };
  }

  const chunks = [];
  let chunk = [];
  let chunkStart = 0;
  const flushChunk = () => {
    if (!chunk.length) return;
    chunks.push({ from: chunkStart, steps: chunk });
    chunk = [];
  };
  const starts = spans.filter(span => span.insertOnly && span.from === 0);
  for (let i = 0; i < play.length; i += 1) {
    const span = spans.find(item => !item.insertOnly && item.from === i);
    if (span) {
      flushChunk();
      i = span.to;
      continue;
    }
    if (!chunk.length) chunkStart = i;
    chunk.push(play[i]);
  }
  flushChunk();

  const caseFlows = chunks.map((item, index) => {
    const name = pbiSubflowName(id, index + 1);
    const openedBefore = spans.some(span => (span.opens || span.name === "SignIn") && span.to < item.from)
      || play.slice(0, item.from).some(step => stepHas(step, op => op.op === "open"));
    const built = buildPadFlow(flowBody, {
      play: item.steps,
      header: [
        `# QABridge PAD flow ${name}`,
        "# Paste this body into a PAD subflow with this exact name.",
        "# Each action has a comment. Browser steps use native PAD actions.",
        "",
      ],
      launchedAlready: openedBefore,
      closeBrowser: false,
      loadLoginEnv: false,
      includeAfter: false,
      recordResults: true,
      stepOffset: item.from,
    });
    if (built.notes) notes.push(...built.notes);
    return {
      name,
      kind: "Case",
      fingerprint: "",
      reused: false,
      params: [],
      text: built.text,
      file: `${name}.robin`,
      local: true,
      from: item.from,
    };
  });

  const paramNames = [...new Set(shared.flatMap(item => item.params || []))];
  const helpers = [
    {
      name: "ReadTestDataIntoVariables",
      kind: "Helper",
      fingerprint: "helper",
      reused: false,
      params: paramNames,
      text: readTestDataFlow(paramNames),
      file: "ReadTestDataIntoVariables.robin",
      local: true,
    },
  ];

  const header = [
    `# QABridge Power Automate Desktop flow${id ? ` for PBI ${id}` : ""}`,
    "# Paste this main body into the Main workspace.",
    "# Main sets the blank variables, loops the Excel data rows, and calls the subflows.",
    "# Paste each shared or case subflow before you paste Main.",
    ...shared.map(item => `# Uses ${item.file}${item.reused ? " (already generated)" : ""}.`),
    ...caseFlows.map(item => `# Uses ${item.file}.`),
    "# Uses ReadTestDataIntoVariables.robin.",
    marks.defines.length || marks.reuses.length ? "# This PBI uses QABridge reusable markers." : "",
    "",
  ].filter((line, index, all) => line !== "" || all[index - 1] !== "");

  const lines = [...header, ...teamSetupLines()];
  lines.push("# Run the case once for each Excel data row.");
  lines.push("LOOP LoopIndex FROM 0 TO TestData.RowsCount - 1 STEP 1");
  lines.push("    # Copy this row into variables.");
  lines.push("    CALL ReadTestDataIntoVariables");
  lines.push("");
  const callLines = [];
  for (const item of starts) emitCall(callLines, item, start);
  let caseIndex = 0;
  for (let i = 0; i < play.length; i += 1) {
    const span = spans.find(item => !item.insertOnly && item.from === i);
    if (span) {
      emitCall(callLines, span, start);
      i = span.to;
      continue;
    }
    const nextSpan = spans.find(item => !item.insertOnly && item.from > i);
    const end = nextSpan ? nextSpan.from - 1 : play.length - 1;
    const flow = caseFlows[caseIndex];
    if (flow) {
      callLines.push(`# Run the case steps in ${flow.name}.`);
      callLines.push(`CALL ${flow.name}`);
      callLines.push("");
      caseIndex += 1;
    }
    i = end;
  }
  for (const item of spans.filter(span => span.insertOnly && span.from !== 0)) emitCall(callLines, item, start);
  for (const line of callLines) lines.push(line ? `    ${line}` : "");
  if (Array.isArray(body?.after) && body.after.length) {
    lines.push("    # Checks after the last step");
    for (const op of body.after) {
      if (op.op === "see" && op.name) {
        lines.push(`    # Wait for web page content. Wait for text '${op.name}' to appear on web page.`);
        lines.push(`    ${waitForText(op.name)}`);
      }
    }
  }
  lines.push("END");
  lines.push("");
  lines.push("# Close the SQL Server connection.");
  lines.push("Database.Close Connection: SQLConnection");
  lines.push("# Close the Excel SQL connection.");
  lines.push("Database.Close Connection: ExcelConnection");
  if (start || spans.some(span => span.opens)) {
    lines.push("# Close the browser that this flow opened.");
    lines.push("WebAutomation.CloseWebBrowser BrowserInstance: Browser");
  }

  return {
    text: `${lines.join("\n").replace(/\n{3,}/g, "\n\n")}\n`,
    notes,
    shared: [...helpers, ...shared, ...caseFlows],
    main: true,
  };
}

export function writePadFlow(folder, secrets = []) {
  const stepsFile = path.join(folder, "steps.json");
  const target = path.join(folder, robinFileName(folder));
  const workbook = path.join(folder, `${pbiId(folder)}.xlsx`);
  if (!fs.existsSync(stepsFile)) {
    fs.rmSync(target, { force: true });
    fs.rmSync(workbook, { force: true });
    return null;
  }
  let body;
  try {
    body = JSON.parse(fs.readFileSync(stepsFile, "utf8"));
  } catch {
    fs.rmSync(target, { force: true });
    fs.rmSync(workbook, { force: true });
    return null;
  }
  let screens = null;
  try {
    screens = JSON.parse(fs.readFileSync(path.join(folder, "screens.json"), "utf8"));
  } catch { /* labels without a saved screen still convert */ }
  let pbiText = "";
  try { pbiText = fs.readFileSync(path.join(folder, "pbi.txt"), "utf8"); } catch { /* the writing standard is optional */ }
  let suggested = "";
  try { suggested = fs.readFileSync(path.join(folder, "suggested-pbi.txt"), "utf8"); } catch { /* Copilot marks are optional */ }
  const built = buildPadBundle(withScreenIds(body, screens), { id: pbiId(folder), folder, pbiText: [suggested, pbiText].filter(text => text.trim()).join("\n") });
  if (!built.text) {
    fs.rmSync(target, { force: true });
    fs.rmSync(workbook, { force: true });
    return null;
  }
  const texts = [built.text, ...built.shared.map(item => item.text).filter(Boolean)];
  if (secrets.some(secret => secret && texts.some(text => text.includes(secret)))) {
    throw new Error("Refusing to write a PAD flow containing a configured secret. Use login placeholders.");
  }
  const dir = commonDir(folder);
  for (const item of built.shared) {
    if (!item.text) continue;
    const targetDir = item.local ? folder : dir;
    const targetFile = path.join(targetDir, item.file);
    if (item.reused && fs.existsSync(targetFile) && fs.readFileSync(targetFile, "utf8") === item.text) continue;
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(targetFile, item.text);
    if (item.local) continue;
    fs.writeFileSync(path.join(dir, `${item.name}.json`), `${JSON.stringify({
      name: item.name,
      kind: item.kind,
      fingerprint: item.fingerprint,
      params: item.params,
      file: item.file,
      sentences: item.sentences || [],
    }, null, 2)}\n`);
  }
  fs.writeFileSync(target, built.text);
  writePadWorkbook(workbook, withScreenIds(body, screens));
  const shared = built.shared.map(item => ({
    ...item,
    path: path.join(item.local ? folder : dir, item.file),
  }));
  return { path: target, notes: built.notes, text: built.text, shared };
}
