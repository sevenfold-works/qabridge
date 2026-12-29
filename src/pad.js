import fs from "node:fs";
import path from "node:path";
import { pbiId, robinFileName } from "./paths.js";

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
  if (!pages.length) return body;
  const controls = pages.flatMap(page => page.controls || []);
  const enrich = (op) => {
    if (!op || op.testId || !op.role || !op.name) return op;
    const hits = controls.filter(control => control.role === op.role && control.name === op.name && control.testId);
    const ids = [...new Set(hits.map(control => `${control.testAttr || ""}:${control.testId}`))];
    if (ids.length !== 1) return op;
    return { ...op, testId: hits[0].testId, testAttr: hits[0].testAttr };
  };
  const steps = (body.steps || []).map(step => ({
    ...step,
    do: Array.isArray(step.do) ? step.do.map(enrich) : step.do,
  }));
  const after = Array.isArray(body.after) ? body.after.map(enrich) : body.after;
  return { ...body, steps, ...(after ? { after } : {}) };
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

function keptPlay(body) {
  const steps = Array.isArray(body?.steps) ? body.steps : [];
  const run = [];
  for (const step of steps) {
    if (!step || step.keep === false || !Array.isArray(step.do) || !step.do.length) continue;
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

function jsLiteral(value) {
  return JSON.stringify(String(value ?? ""));
}

function roleSelector(role) {
  if (role === "link") return "a,[role=link]";
  if (role === "button") return "button,[role=button],input[type=submit],input[type=button],input[type=reset]";
  if (role === "heading") return "h1,h2,h3,h4,h5,h6,[role=heading]";
  if (role === "textbox") return "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]),textarea,[role=textbox]";
  if (role === "combobox") return "select,[role=combobox]";
  if (role === "option") return "option,[role=option]";
  if (role === "checkbox") return "input[type=checkbox],[role=checkbox]";
  if (role === "radio") return "input[type=radio],[role=radio]";
  if (role === "menuitem") return "[role=menuitem]";
  if (role) return `[role=${role}]`;
  return "*";
}

function finderJs(op) {
  const role = op.role || "";
  const name = op.name || "";
  const exact = op.exact !== false;
  return [
    "function vis(el){var s=window.getComputedStyle(el);return s.display!==\"none\"&&s.visibility!==\"hidden\"&&el.getClientRects().length>0;}",
    "function nm(el){var t=el.getAttribute(\"aria-label\")||el.innerText||el.textContent||el.value||el.getAttribute(\"placeholder\")||\"\";return String(t).replace(/\\s+/g,\" \").trim();}",
    `var sel=${jsLiteral(roleSelector(role))};`,
    `var want=${jsLiteral(name)};`,
    `var exact=${exact ? "true" : "false"};`,
    "var hits=[];var nodes=document.querySelectorAll(sel);",
    "for(var i=0;i<nodes.length;i++){var el=nodes[i];if(!vis(el))continue;var n=nm(el);if(want?(exact?n===want:n.indexOf(want)>=0):true)hits.push(el);}",
  ].join("");
}

function runJs(lines, resultVar = "JsResult") {
  const body = `function ExecuteScript() { ${lines} }`;
  return `WebAutomation.ExecuteJavascript BrowserInstance: Browser Javascript: ${robinString(body)} Result=> ${resultVar}`;
}

function requireJs(okMessage) {
  return [
    `IF JsResult <> ${robinString("OK")} THEN`,
    `    ${fail(okMessage)}`,
    "END",
  ];
}

function nativeClick(selector, { double = false, dialog = null } = {}) {
  const clickType = double ? "WebAutomation.ClickType.DoubleClick" : "WebAutomation.ClickType.LeftClick";
  const common = `OffsetY: 0 WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser OffsetX: 0`;
  const tail = `ClickType: ${clickType} MousePositionRelativeToElement: WebAutomation.RectangleEdgePoint.MiddleCenter MouseClick: True`;
  if (dialog === "dismiss") return `WebAutomation.Click.ClickCloseDialog ${common} ${tail}`;
  if (dialog === "accept") return `WebAutomation.Click.ClickPressDialogButton ${common} DialogButton: ${robinString("OK")} ${tail}`;
  return `WebAutomation.Click.Click ${common} ${tail}`;
}

function nativeFill(selector, textExpr) {
  return `WebAutomation.PopulateTextField.PopulateTextField WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser UnfocusAfterPopulate: True EmulateTyping: False Text: ${textExpr} Mode: WebAutomation.PopulateTextMode.Replace`;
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
    if (step.url) return step.url;
  }
  return null;
}

export function buildPadFlow(body, { id = "" } = {}) {
  const play = keptPlay(body);
  const notes = [];
  if (!play.length) return { text: null, notes: ["No runnable steps."] };
  const start = firstUrl(play);
  if (!start) return { text: null, notes: ["The steps do not open a page."] };

  const delay = clickDelaySeconds(body);
  const lines = [
    `# QABridge Power Automate Desktop flow${id ? ` for PBI ${id}` : ""}`,
    "# Paste this whole file into an empty desktop flow.",
    "# Native browser actions are used when a control has an id or name.",
    "# JavaScript is used only when the step has a role and label, and no id.",
    "# Sign-in values come from Windows environment variables. They are not stored in this file.",
    "",
  ];

  for (const name of loginNames(play)) lines.push(...loadEnv(name), "");

  let launched = false;
  let pendingDialog = null;
  let usedJs = false;

  const ensureBrowser = (url) => {
    if (launched) {
      lines.push(`WebAutomation.GoToWebPage.GoToWebPage BrowserInstance: Browser Url: ${robinString(url)} WaitForPageToLoadTimeout: 60`);
      return;
    }
    lines.push(`WebAutomation.LaunchChrome.LaunchChrome Url: ${robinString(url)} WindowState: WebAutomation.BrowserWindowState.Normal ClearCache: False ClearCookies: False WaitForPageToLoadTimeout: 60 Timeout: 60 BrowserInstance=> Browser`);
    launched = true;
  };

  const pauseClick = () => {
    if (delay) lines.push(`WAIT ${delay}`);
  };

  for (const [index, step] of play.entries()) {
    lines.push(`# Step ${index + 1}. ${String(step.text || "").replace(/\r?\n/g, " ")}`);
    for (const op of step.do) {
      if (op.op === "open") {
        ensureBrowser(op.url);
        continue;
      }
      if (!launched) ensureBrowser(start);

      if (op.op === "wait") {
        const seconds = Math.max(0, Number(op.ms) || 0) / 1000;
        if (seconds) lines.push(`WAIT ${seconds}`);
        continue;
      }
      if (op.op === "back") {
        lines.push("WebAutomation.GoToWebPage.NavigateBack WaitForPageToLoadTimeout: 60 BrowserInstance: Browser");
        continue;
      }
      if (op.op === "forward") {
        lines.push("WebAutomation.GoToWebPage.NavigateForward WaitForPageToLoadTimeout: 60 BrowserInstance: Browser");
        continue;
      }
      if (op.op === "dialog") {
        pendingDialog = op.action === "dismiss" ? "dismiss" : "accept";
        continue;
      }
      if (op.op === "closeTab") {
        if (op.which === "new" && start) {
          lines.push(`WebAutomation.LaunchChrome.AttachToChromeByUrl TargetDesktop: ${robinString("")} CommunicationMode: WebAutomation.BrowserCommunicationMethod.Extension TabUrl: ${robinString(start)} AttachTimeout: 10 MatchMode: WebAutomation.MatchMode.Mixed BrowserInstance=> Browser`);
        }
        continue;
      }
      if (op.op === "press") {
        pauseClick();
        const key = String(op.key || "");
        const send = key.length === 1 ? key : `{${key}}`;
        lines.push(`MouseAndKeyboard.SendKeys.FocusAndSendKeys TextToSend: ${robinString(send)} DelayBetweenKeystrokes: 10 SendTextAsHardwareKeys: False`);
        continue;
      }
      if (op.op === "url") {
        lines.push("WebAutomation.GetDetailsOfWebPage BrowserInstance: Browser DetailsType: WebAutomation.DetailsType.URLAddress Details=> PageUrl");
        lines.push(`IF NOT(Contains(PageUrl, ${robinString(op.path || "")}, False)) THEN`);
        lines.push(`    ${fail(`The page address did not contain ${op.path || ""}.`)}`);
        lines.push("END");
        continue;
      }
      if (op.op === "see") {
        const selector = cssSelector(op);
        if (selector) {
          lines.push(`WAIT (WebAutomation.WaitForWebPageContent.WebPageToContainElement BrowserInstance: Browser Control: ${robinString(selector)}) FOR 60`);
        } else if (op.name) {
          const wait = `WAIT (WebAutomation.WaitForWebPageContent.WebPageToContainText BrowserInstance: Browser Text: ${robinString(op.name)}) FOR 60`;
          if (lines.at(-1) !== wait) lines.push(wait);
        }
        continue;
      }

      const selector = cssSelector(op);
      if (op.op === "fill") {
        if (op.value === "<value>" || (op.value == null && !op.env)) {
          lines.push(fail(`Step ${index + 1} still needs a typed value.`));
          notes.push(`Step ${index + 1} still needs a typed value.`);
          continue;
        }
        const textExpr = op.env ? varName(op.env) : robinString(op.value ?? "");
        if (selector) {
          const field = op.env?.includes("PASSWORD") ? `${selector}[type="password"]` : selector;
          lines.push(nativeFill(field, textExpr));
        } else {
          usedJs = true;
          lines.push(runJs(`${finderJs(op)}if(!hits.length)return "NOT_FOUND";hits[0].focus();hits[0].value="";return "OK";`));
          lines.push(...requireJs(`Could not find ${op.name || "the field"}.`));
          if (op.env) {
            lines.push(`MouseAndKeyboard.SendKeys.FocusAndSendKeys TextToSend: ${textExpr} DelayBetweenKeystrokes: 10 SendTextAsHardwareKeys: False`);
          } else {
            lines.push(runJs(`${finderJs(op)}if(!hits.length)return "NOT_FOUND";var el=hits[0];el.focus();el.value=${jsLiteral(op.value ?? "")};el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return "OK";`));
            lines.push(...requireJs(`Could not fill ${op.name || "the field"}.`));
          }
        }
        continue;
      }
      if (op.op === "choose") {
        const listName = `Choice${index + 1}`;
        lines.push(`SET ${listName} TO [${robinString(op.value || "")}]`);
        if (selector) {
          lines.push(`WebAutomation.SetDropDownListValue.SetDropDownListValueByName UseRegularExpression: False WaitForPageToLoadTimeout: 60 Control: ${robinString(selector)} BrowserInstance: Browser OptionNames: ${listName}`);
        } else {
          usedJs = true;
          lines.push(runJs(`${finderJs({ ...op, role: op.role || "combobox" })}if(!hits.length)return "NOT_FOUND";var el=hits[0];var want=${jsLiteral(op.value || "")};if(el.tagName==="SELECT"){for(var j=0;j<el.options.length;j++){if(el.options[j].text===want||el.options[j].value===want){el.selectedIndex=j;el.dispatchEvent(new Event("change",{bubbles:true}));return "OK";}}}return "NOT_FOUND";`));
          lines.push(...requireJs(`Could not choose ${op.value || "the list value"}.`));
        }
        continue;
      }
      if (op.op === "hover") {
        pauseClick();
        if (selector) {
          lines.push(`WebAutomation.HoverOverElement BrowserInstance: Browser Control: ${robinString(selector)} UseActualMouse: False`);
        } else {
          usedJs = true;
          lines.push(runJs(`${finderJs(op)}if(!hits.length)return "NOT_FOUND";hits[0].dispatchEvent(new MouseEvent("mouseover",{bubbles:true}));return "OK";`));
          lines.push(...requireJs(`Could not hover ${op.name || "the control"}.`));
        }
        continue;
      }
      if (op.op === "click" || op.op === "dblclick") {
        pauseClick();
        const dialog = pendingDialog;
        pendingDialog = null;
        if (selector) {
          lines.push(nativeClick(selector, { double: op.op === "dblclick", dialog }));
        } else {
          usedJs = true;
          const method = op.op === "dblclick" ? "dblclick" : "click";
          lines.push(runJs(`${finderJs(op)}if(!hits.length)return "NOT_FOUND";hits[0].${method}();return "OK";`));
          lines.push(...requireJs(`Could not click ${op.name || "the control"}.`));
          if (dialog) notes.push(`Step ${index + 1} expected a browser dialog. Handle that dialog in PAD if the page shows one.`);
        }
        if (op.newTab && step.lands?.url) {
          lines.push(`WebAutomation.LaunchChrome.AttachToChromeByUrl TargetDesktop: ${robinString("")} CommunicationMode: WebAutomation.BrowserCommunicationMethod.Extension TabUrl: ${robinString(step.lands.url)} AttachTimeout: 10 MatchMode: WebAutomation.MatchMode.Mixed BrowserInstance=> Browser`);
        } else if (op.newTab) {
          notes.push(`Step ${index + 1} opens a new tab. Attach PAD to that tab if the next action misses the page.`);
        }
        continue;
      }
      if (op.op === "drag") {
        usedJs = true;
        pauseClick();
        lines.push(runJs(`${finderJs(op)}if(!hits.length)return "NOT_FOUND";var src=hits[0];${finderJs({ role: op.toRole, name: op.toName, exact: true })}if(!hits.length)return "NOT_FOUND";var dst=hits[0];src.dispatchEvent(new DragEvent("dragstart",{bubbles:true}));dst.dispatchEvent(new DragEvent("drop",{bubbles:true}));return "OK";`));
        lines.push(...requireJs(`Could not drag ${op.name || "the control"}.`));
        notes.push(`Step ${index + 1} uses JavaScript drag and drop. If the page ignores it, record that drag in PAD.`);
        continue;
      }
      notes.push(`Step ${index + 1} has an action PAD conversion does not cover: ${op.op}.`);
      lines.push(`# Unsupported action: ${op.op}`);
    }
    lines.push("");
  }

  if (Array.isArray(body?.after)) {
    lines.push("# Checks after the last step");
    for (const op of body.after) {
      if (op.op === "see" && op.name) {
        lines.push(`WAIT (WebAutomation.WaitForWebPageContent.WebPageToContainText BrowserInstance: Browser Text: ${robinString(op.name)}) FOR 60`);
      }
    }
    lines.push("");
  }

  if (launched) lines.push("WebAutomation.CloseWebBrowser BrowserInstance: Browser");
  if (usedJs) notes.push("Some steps use JavaScript on the page because they have a label and no id.");
  return { text: `${lines.join("\n").replace(/\n{3,}/g, "\n\n")}\n`, notes };
}

export function writePadFlow(folder, secrets = []) {
  const stepsFile = path.join(folder, "steps.json");
  const target = path.join(folder, robinFileName(folder));
  if (!fs.existsSync(stepsFile)) {
    fs.rmSync(target, { force: true });
    return null;
  }
  let body;
  try {
    body = JSON.parse(fs.readFileSync(stepsFile, "utf8"));
  } catch {
    fs.rmSync(target, { force: true });
    return null;
  }
  let screens = null;
  try {
    screens = JSON.parse(fs.readFileSync(path.join(folder, "screens.json"), "utf8"));
  } catch { /* labels without a saved screen still convert */ }
  const built = buildPadFlow(withScreenIds(body, screens), { id: pbiId(folder) });
  if (!built.text) {
    fs.rmSync(target, { force: true });
    return null;
  }
  if (secrets.some(secret => secret && built.text.includes(secret))) {
    throw new Error("Refusing to write a PAD flow containing a configured secret. Use login placeholders.");
  }
  fs.writeFileSync(target, built.text);
  return { path: target, notes: built.notes, text: built.text };
}
