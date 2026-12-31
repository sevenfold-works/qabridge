// Draft steps come from what the tester did. Copilot only marks them and
// suggests missing ones; the tester decides the final list.

const MAX = { steps: 600, added: 50, text: 300, reason: 300 };
const ID = /^[SACT]\d{1,4}$/;
const clip = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

function controlKey(control) {
  return `${control.role}\n${control.name.toLowerCase()}\n${control.testId ?? ""}`;
}

function addControl(screen, control) {
  if (!control?.name || screen.controls.length >= 400) return;
  const key = controlKey(control);
  const existing = screen.controls.find(item => controlKey(item) === key);
  if (existing) {
    if (!existing.href && control.href) existing.href = control.href;
    return;
  }
  screen.controls.push(control);
}

// Recordings are combined in the order given. Screens seen in more than one keep every control once.
// A click is kept even when the page changed before the control list was saved.
export function mergeRecordings(recordings) {
  const screens = [];
  const events = [];
  const screenFor = url => {
    let into = screens.find(item => item.url === url);
    if (!into) screens.push(into = { url, controls: [] });
    return into;
  };
  recordings.forEach((recording, rec) => {
    for (const screen of recording.screens) {
      const into = screenFor(screen.url);
      for (const control of screen.controls) addControl(into, control);
    }
    for (const event of recording.events) events.push({ ...event, rec });
  });
  for (const event of events) {
    if (!["click", "fill", "select", "hover", "dblclick", "drag"].includes(event.type) || !event.name || !event.url) continue;
    const control = { role: event.role || "button", name: event.name };
    if (event.testId) {
      control.testId = event.testId;
      if (event.testAttr) control.testAttr = event.testAttr;
    }
    if (event.href) control.href = event.href;
    addControl(screenFor(event.url), control);
    if (event.type === "drag" && event.toName) addControl(screenFor(event.url), { role: event.toRole || "button", name: event.toName });
  }
  return { screens, events };
}

const id = e => (e.testId ? ` [${e.testId}]` : "");

export function draftSteps(recordings, keep, pbi) {
  const suffix = /^\d{1,15}$/.test(String(pbi || "")) ? `_${pbi}` : "";
  const steps = [];
  recordings.forEach((recording, rec) => {
    const where = new Map();
    const fills = recording.events.filter(e => e.type === "fill");
    let opened = false;
    let newTab = false;
    const add = (text, e, on) => {
      const note = e.tab > 1 ? `In tab ${e.tab}. The script uses one tab.` : "";
      if (e.type === "click" && steps.at(-1)?.text === text && steps.at(-1).rec === rec) return null;
      newTab = false;
      const step = { id: `S${steps.length + 1}`, rec, text, url: on?.url ?? "", heading: on?.heading ?? "", note };
      steps.push(step);
      return step;
    };
    // The page a step led to: the first kept screen after it whose address changed.
    const land = (e, previous) => {
      const last = steps.at(-1);
      if (!last || last.rec !== rec) return;
      if (last.lands) {
        if (!last.lands.heading && e.heading && last.lands.url === e.url) last.lands.heading = e.heading;
        return;
      }
      if (e.url !== previous?.url || /^Go (?:back|forward)\./.test(last.text)) {
        last.lands = { url: e.url, heading: e.heading ?? "", newTab: newTab || e.tab > 1 };
      }
    };
    for (const e of recording.events) {
      if (e.type === "tab") {
        newTab = true;
        continue;
      }
      if (e.type === "screen") {
        const previous = where.get(e.tab);
        where.set(e.tab, { url: e.url, heading: e.heading ?? "" });
        if (!opened && e.tab === 1 && keep.has(e.url)) {
          opened = true;
          const step = add(`Open ${e.url}.`, e, where.get(e.tab));
          if (step) step.lands = { url: e.url, heading: e.heading ?? "", newTab: false };
        } else if (opened && keep.has(e.url)) {
          land(e, previous);
        }
        continue;
      }
      const on = where.get(e.tab);
      if (e.type === "back" || e.type === "forward") {
        if (opened) add(e.type === "back" ? "Go back." : "Go forward.", e, on);
        continue;
      }
      if (e.type === "press") {
        if (opened) add(e.name ? `Press ${e.key} on the ${e.name} ${e.role || "control"}.` : `Press ${e.key}.`, e, on);
        continue;
      }
      if (e.type === "dialog") {
        if (opened) add(`Accept the ${e.kind || "alert"} dialog.`, e, on);
        continue;
      }
      if (!["click", "fill", "select", "hover", "dblclick", "drag"].includes(e.type) || !e.name) continue;
      const url = e.url || on?.url;
      if (!keep.has(url)) continue;
      if (e.type === "hover") {
        const around = recording.events.filter(item => ["click", "dblclick", "hover", "fill", "select", "press", "drag", "back", "forward"].includes(item.type));
        const at = around.indexOf(e);
        const prev = around[at - 1];
        const next = around[at + 1];
        if ([prev, next].some(item => item && ["click", "dblclick"].includes(item.type) && item.name === e.name)) continue;
        add(`Hover the ${e.name} ${e.role}${id(e)}.`, e, on);
      }
      if (e.type === "dblclick") add(`Double-click the ${e.name} ${e.role}${id(e)}.`, e, on);
      if (e.type === "drag") add(`Drag the ${e.name} ${e.role} to the ${e.toName} ${e.toRole || "control"}.`, e, on);
      if (e.type === "click") {
        const recent = steps.filter(step => step.rec === rec).slice(-8).map(step => step.text.toLowerCase());
        for (const item of Array.isArray(e.trail) ? e.trail : []) {
          if (!item?.name || !["button", "link", "menuitem"].includes(item.role)) continue;
          const already = recent.some(text => text.includes(item.name.toLowerCase()) && /\b(?:hover|click)\b/.test(text));
          if (!already) add(`Hover the ${item.name} ${item.role}.`, { ...e, type: "hover" }, on);
        }
        add(`Click the ${e.name} ${e.role}${id(e)}.`, e, on);
      }
      if (e.type === "select") add(`Choose <value> in ${e.name}${id(e)}.`, e, on);
      if (e.type === "fill") {
        const signIn = fills.some(other => other.secret && (other.url || "") === (e.url || ""));
        const value = e.secret ? `\${QA_PASSWORD${suffix}}`
          : signIn && /user|login|e-?mail|account|sign.?in/i.test(e.name) ? `\${QA_USER_ID${suffix}}` : "<value>";
        add(`Enter ${value} in ${e.name}${id(e)}.`, e, on);
      }
    }
  });
  return steps;
}

// The handoff lists steps under the page they happen on.
export function draftText(steps, names = []) {
  const lines = [];
  let rec = -1;
  let page = "";
  for (const step of steps) {
    if (step.rec !== rec && names.length > 1) {
      rec = step.rec;
      lines.push(`${lines.length ? "\n" : ""}Recording ${rec + 1}:`);
      page = "";
    }
    const here = step.url ? `On ${step.url}${step.heading ? ` (heading "${step.heading}")` : ""}:` : "";
    if (here && here !== page) lines.push(here);
    page = here || page;
    lines.push(`${step.id}. ${step.text}${step.note ? ` (${step.note})` : ""}`);
  }
  return lines.join("\n");
}

export const isLegacy = reply =>
  !Array.isArray(reply?.stepReview) && !Array.isArray(reply?.addSteps) &&
  Array.isArray(reply?.steps) && reply.steps.some(step => typeof step === "string");

// A short literal copied from the work item. Anything else stays <value> for the tester.
function suppliedValue(item) {
  const direct = clip(item?.value, 80);
  const spoken = clip(item?.reason, MAX.reason).match(/^Tester enters (.+?), as given in the work item\.?$/i);
  const value = direct || (spoken ? clip(spoken[1], 80) : "");
  if (!value || /[`${}<>[\]]/.test(value) || /\bin\b/i.test(value)) return "";
  return value;
}

function applyValue(text, value) {
  if (!value || !/<value>/i.test(text)) return text;
  return text.replace(/<value>/i, value);
}

// Fills <value> only when this reply names the text. A step the tester already edited is left as it is.
export function statedValues(plan, reply) {
  if (!Array.isArray(plan) || !reply || typeof reply !== "object") return plan;
  const review = new Map();
  for (const item of Array.isArray(reply.stepReview) ? reply.stepReview : []) {
    if (item && typeof item.id === "string") review.set(item.id, item);
  }
  return plan.map(step => {
    const text = applyValue(step.text, suppliedValue(review.get(step.id)));
    return text === step.text ? step : { ...step, text };
  });
}

// Copilot's marks are suggestions. Unknown ids are ignored and every draft step stays in the list.
export function planFrom(drafts, reply) {
  if (isLegacy(reply)) {
    return reply.steps.filter(step => typeof step === "string" && step.trim()).slice(0, MAX.steps)
      .map((text, i) => ({ id: `C${i + 1}`, text: clip(text, MAX.text), keep: true, reason: "", source: "copilot" }));
  }
  const review = new Map();
  for (const item of Array.isArray(reply?.stepReview) ? reply.stepReview : []) {
    if (item && typeof item.id === "string") review.set(item.id, item);
  }
  const plan = drafts.map(step => ({
    id: step.id, text: step.text, keep: review.get(step.id)?.keep !== false,
    reason: clip(review.get(step.id)?.reason, MAX.reason), source: "recording",
    url: step.url, heading: step.heading, note: step.note, lands: step.lands,
  }));
  const added = (Array.isArray(reply?.addSteps) ? reply.addSteps : []).filter(item => clip(item?.text, MAX.text)).slice(0, MAX.added);
  added.forEach((item, i) => {
    const step = { id: `A${i + 1}`, text: applyValue(clip(item.text, MAX.text), suppliedValue(item)), keep: true, reason: clip(item.reason, MAX.reason), source: "copilot" };
    if (item.after === "start") {
      let at = /^Open /.test(plan[0]?.text ?? "") ? 1 : 0;
      while (plan[at]?.id.startsWith("A")) at += 1;
      plan.splice(at, 0, step);
      return;
    }
    let at = plan.findIndex(s => s.id === item.after);
    if (at < 0) return plan.push(step);
    while (plan[at + 1]?.source === "copilot" && plan[at + 1].id.startsWith("A")) at += 1;
    plan.splice(at + 1, 0, step);
  });
  return statedValues(plan.slice(0, MAX.steps), reply);
}

// The tester's list wins. Metadata comes from the saved plan, never from the page.
export function applyEdits(plan, edits) {
  if (!Array.isArray(edits) || edits.length > MAX.steps) throw new Error("Send at most 600 steps.");
  const known = new Map(plan.map(step => [step.id, step]));
  const ids = new Set();
  let tester = Math.max(0, ...plan.filter(s => s.id.startsWith("T")).map(s => Number(s.id.slice(1))));
  return edits.map(edit => {
    let stepId = typeof edit?.id === "string" && ID.test(edit.id) && known.has(edit.id) ? edit.id : `T${++tester}`;
    if (ids.has(stepId)) stepId = `T${++tester}`;
    ids.add(stepId);
    const base = known.get(stepId) ?? { source: "tester", reason: "" };
    // A tick only counts for a page that was seen when recording. The page itself comes from the saved plan.
    const check = edit.check === true && Boolean(base.lands?.heading) && !base.lands.newTab;
    return { ...base, id: stepId, text: clip(edit.text, MAX.text), keep: edit.keep !== false, check };
  });
}

// Expected results follow their step. If the tester removed it, they move to the nearest kept step before it.
export function composeReply(reply, plan) {
  const final = plan.filter(step => step.keep && step.text);
  const legacy = isLegacy(reply);
  const position = item => {
    const anchor = typeof item?.after === "string" ? item.after
      : legacy && Number.isInteger(item?.step) ? `C${item.step}` : null;
    let at = plan.findIndex(step => step.id === anchor);
    while (at >= 0 && !(plan[at].keep && plan[at].text)) at -= 1;
    return at < 0 ? undefined : final.indexOf(plan[at]) + 1;
  };
  const seen = final.flatMap((step, index) => step.lands?.heading
    ? [{ step: index + 1, text: step.text, heading: step.lands.heading, url: step.lands.url, newTab: Boolean(step.lands.newTab), checked: step.check === true && !step.lands.newTab }]
    : []);
  return {
    title: reply.title, preconditions: reply.preconditions,
    seen,
    steps: final.map(step => step.text),
    // The page each kept step ended on. A click that opens a submenu stays on the same page,
    // so fall back to where the step happened when it did not navigate.
    landings: final.map((step, index) => ({ step: index + 1, url: step.lands?.url || step.url || "", newTab: Boolean(step.lands?.newTab) })),
    expectedResults: (Array.isArray(reply.expectedResults) ? reply.expectedResults : [])
      .map(item => ({ text: item?.text, source: item?.source, step: position(item) })),
    checks: reply.checks, gaps: reply.gaps,
  };
}
