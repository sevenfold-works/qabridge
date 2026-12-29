import { credentialKind, loginInputs, loginOrigin } from "./credentials.js";

function jsString(value) {
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r").replace(/\n/g, "\\n")}'`;
}

function visibleLine(control, pageVar = "page") {
  if (control.role === "heading") {
    return `await expect(${pageVar}.getByRole('heading', { name: ${jsString(control.name)} })).toBeVisible();`;
  }
  if (control.testId) return `await expect(${locator(control, pageVar)}).toBeVisible();`;
  if (!control.role) return "";
  return `await expect(${pageVar}.getByRole(${jsString(control.role)}, { name: ${jsString(control.name)}, exact: true })).toBeVisible();`;
}

function locator(control, pageVar = "page") {
  const id = jsString(control.testId);
  if (control.testAttr === "data-testid") return `${pageVar}.getByTestId(${id})`;
  if (control.testAttr === "id") return `${pageVar}.locator(${jsString(`[id="${control.testId}"]`)})`;
  if (control.testAttr === "name") return `${pageVar}.locator(${jsString(`[name="${control.testId}"]`)})`;
  if (control.testAttr === "id-suffix") return `${pageVar}.locator(${jsString(`[id$="--${control.testId}"]`)})`;
  return `${pageVar}.locator(${jsString(`[data-test="${control.testId}"]`)})`;
}

function actionTarget(control) {
  if (control.testId) return locator(control);
  if (!control.role) return "";
  return `page.getByRole(${jsString(control.role)}, { name: ${jsString(control.name)}, exact: true })`;
}

function sharedId(control, list) {
  if (!control?.testId) return false;
  return list.filter(item => item.testId === control.testId && (item.testAttr || "") === (control.testAttr || "")).length > 1;
}

function typedValue(step) {
  const match = String(step).match(/\b(?:enter|type|fill)\s+(.+?)\s+in\b/i);
  if (!match) return null;
  const value = match[1].trim().replace(/^the\s+/i, "");
  if (/^(a|an)\s+/i.test(value) || /^valid\b/i.test(value)) return null;
  return value;
}

function chosenValue(step) {
  const text = String(step).replace(/\[[^\]]+\]/g, " ").replace(/\s+/g, " ").trim();
  const match = text.match(/^(?:on .+?,\s*)?(?:choose|select)\s+(.+?)(?:\s+in\s+.+)?\.?$/i);
  if (!match) return null;
  const value = match[1].trim().replace(/^the\s+/i, "");
  if (/^(a|an)\s+/i.test(value) || /^valid\b/i.test(value)) return null;
  return value;
}

function controlIds(step) {
  return [...String(step).matchAll(/\[([^\]\s]+)\]/g)].map((match) => match[1]);
}

// Longer names first so menuitemradio is not read as menuitem.
const ACTION_ROLES = ["menuitemradio", "menuitemcheckbox", "menuitem", "combobox", "checkbox", "option", "button", "switch", "radio", "link", "tab"];
const ACTION_ROLE_WORDS = ACTION_ROLES.join("|");
const ACTION_LABEL_WORDS = `${ACTION_ROLE_WORDS}|field|textbox|searchbox|menu|control`;

function indexControls(screens) {
  const pages = screens?.screens || [];
  const controls = [];
  const byId = new Map();
  for (const page of pages) {
    for (const control of page.controls || []) {
      const item = { ...control, url: page.url };
      controls.push(item);
      if (!control.testId) continue;
      const list = byId.get(control.testId) || [];
      list.push(item);
      byId.set(control.testId, list);
    }
  }
  return { pages, controls, byId };
}

function pagePath(url) {
  return String(url || "").replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "");
}

const STOP = new Set(
  "a an the and or to of in on for with from into that this user users page must able their before after them they was were are you your its not but clicking entering click enter valid button text heading displays logs redirects navigates changes increases over".split(
    " ",
  ),
);

function contentWords(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !STOP.has(word));
}

function bigrams(words) {
  const pairs = [];
  for (let i = 0; i < words.length - 1; i += 1) pairs.push(`${words[i]} ${words[i + 1]}`);
  return pairs;
}

function wordCounts(texts) {
  const counts = new Map();
  for (const text of texts) {
    for (const word of new Set(contentWords(text))) counts.set(word, (counts.get(word) || 0) + 1);
  }
  return counts;
}

function uniqueWords(texts) {
  const unique = new Set();
  for (const [word, count] of wordCounts(texts)) if (count === 1 && word.length >= 6) unique.add(word);
  return unique;
}

function matchScore(hay, needle, unique) {
  const hayWords = contentWords(hay);
  const hayPairs = new Set(bigrams(hayWords));
  const needleWords = contentWords(needle);
  let points = 0;
  for (const pair of bigrams(needleWords)) if (hayPairs.has(pair)) points += 10;
  for (const word of new Set(needleWords)) {
    if (unique.has(word) && hayWords.includes(word)) points += 4;
  }
  return points;
}

function bestIndex(needle, hays, unique) {
  let best = -1;
  let bestScore = 0;
  let second = 0;
  hays.forEach((hay, index) => {
    const points = matchScore(hay, needle, unique);
    if (points > bestScore) {
      second = bestScore;
      bestScore = points;
      best = index;
    } else if (points > second) second = points;
  });
  if (bestScore === 0 || bestScore === second) return -1;
  return best;
}

function stepNumbers(items) {
  const ns = [];
  for (const item of items) {
    if (item.n && ns.at(-1) !== item.n) ns.push(item.n);
  }
  return ns;
}

function groupLines(annotated, expected, checks) {
  const notes = expected || [];
  // A line may already know its expected result (an anchored check); otherwise guess below.
  const owners = annotated.map((item) => (Number.isInteger(item.own) ? item.own : -1));
  const unique = uniqueWords(notes);
  annotated.forEach((item, index) => {
    if (owners[index] >= 0) return;
    if (item.kind === "url") {
      const hits = notes
        .map((note, noteIndex) => (note.includes(item.path) ? noteIndex : -1))
        .filter((noteIndex) => noteIndex >= 0);
      if (hits.length === 1) owners[index] = hits[0];
      return;
    }
    if (item.kind === "visible") {
      const hits = notes
        .map((note, noteIndex) => (item.name && note.includes(item.name) ? noteIndex : -1))
        .filter((noteIndex) => noteIndex >= 0);
      if (hits.length === 1) owners[index] = hits[0];
      return;
    }
    if (item.kind === "action" && item.step) owners[index] = bestIndex(item.step, notes, unique);
  });

  if (annotated.length && owners.every((owner) => owner < 0) && notes.length) {
    return [{ comments: [...notes, ...(checks || [])], lines: annotated.map((item) => item.line), ns: stepNumbers(annotated) }];
  }

  let next = -1;
  for (let index = owners.length - 1; index >= 0; index -= 1) {
    if (owners[index] >= 0) next = owners[index];
    else if (next >= 0) owners[index] = next;
  }
  let previous = -1;
  for (let index = 0; index < owners.length; index += 1) {
    if (owners[index] >= 0) previous = owners[index];
    else if (previous >= 0) owners[index] = previous;
  }

  const sections = [];
  annotated.forEach((item, index) => {
    const owner = owners[index];
    const current = sections[sections.length - 1];
    if (!current || current.owner !== owner) {
      sections.push({
        owner,
        comments: owner >= 0 ? [notes[owner]] : [],
        lines: [item.line],
        hay: owner >= 0 ? notes[owner] : "",
        ns: item.n ? [item.n] : [],
      });
      return;
    }
    current.lines.push(item.line);
    if (item.n && current.ns.at(-1) !== item.n) current.ns.push(item.n);
  });

  const used = new Set(sections.map((section) => section.owner).filter((owner) => owner >= 0));
  for (let index = 0; index < notes.length; index += 1) {
    if (!used.has(index)) sections.push({ owner: index, comments: [notes[index]], lines: [], hay: notes[index], ns: [] });
  }

  const leftovers = [];
  for (const check of checks || []) {
    const hays = sections.map((section) => `${section.hay}\n${section.lines.join("\n")}`);
    const index = bestIndex(check, hays, uniqueWords(hays));
    if (index >= 0 && matchScore(hays[index], check, uniqueWords(hays)) >= 10) sections[index].comments.push(check);
    else leftovers.push(check);
  }
  if (leftovers.length) sections.push({ comments: leftovers, lines: [], ns: [] });
  return sections.map((section) => ({ comments: section.comments, lines: section.lines, ns: section.ns || [] }));
}

export function actionsFromWalk({ steps, screens, expected, checks, seen = [], landings = [], anchored = [] }) {
  const { pages, controls, byId } = indexControls(screens);
  const loginFields = new Set();
  const annotated = [];
  const gaps = [];
  const issues = [];
  const observations = [];
  function issue(number, message, detail = "") {
    issues.push({ number, message });
    gaps.push(`Step ${number}: ${message}${detail}`);
  }
  const asserted = new Set();
  const notes = expected || [];
  const expectedText = notes.join("\n");
  const expectedPaths = [...expectedText.matchAll(/\/[A-Za-z0-9][A-Za-z0-9./_-]*\.html?/g)].map((match) => match[0]);
  const firstUrl = pages.find((page) => String(page.url).startsWith("http"))?.url;
  const seenVisible = new Set();
  const firstStep = (steps || [])[0];
  const opensFirst = typeof firstStep === "string" && firstStep.match(/^open\s+(https?:\/\/\S+?)\.?$/i)?.[1] === firstUrl;
  if (firstUrl) annotated.push({ line: `await page.goto(${jsString(firstUrl)});`, kind: "goto", ...(opensFirst ? { step: firstStep, n: 1 } : {}) });

  function urlLine(path) {
    return `await expect(page).toHaveURL(/${path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}/);`;
  }

  function assertPath(path) {
    if (!path || asserted.has(path)) return;
    if (!expectedPaths.some((item) => path.endsWith(item) || item.endsWith(path))) return;
    asserted.add(path);
    annotated.push({ line: urlLine(path), kind: "url", path });
  }

  function pageForPath(path) {
    return pages.find((page) => {
      const current = pagePath(page.url);
      return current === path || current.endsWith(path) || path.endsWith(current);
    });
  }

  function pushVisible(control) {
    if (!control?.name || control.role !== "heading") return;
    const key = `${control.role}\n${control.name}`;
    if (seenVisible.has(key)) return;
    const line = visibleLine(control);
    if (!line) return;
    seenVisible.add(key);
    annotated.push({ line, kind: "visible", name: control.name });
  }

  function relatedText(step, control) {
    return notes.filter((note) => {
      if (!note.includes(control.name)) return false;
      // A later action in the same sentence may cause the navigation.
      if (/\band then\b/i.test(note.slice(note.indexOf(control.name) + control.name.length))) return false;
      if (/\blink\b/i.test(step) && !/\blink\b/i.test(note)) return false;
      if (/\bbutton\b/i.test(step) && !/\bbutton\b/i.test(note)) return false;
      return true;
    }).join("\n");
  }

  function assertAfterClick(step, control) {
    const text = relatedText(step, control);
    if (!text) return;
    const homes = pages.filter((page) => (page.controls || []).some((item) => item.role === control.role && item.name === control.name && item.testId === control.testId));
    const homePages = homes.length === 1 ? homes : [];
    for (const path of expectedPaths.filter((item) => text.includes(item))) {
      assertPath(path);
      for (const item of pageForPath(path)?.controls || []) {
        if (text.includes(`heading ${item.name}`)) pushVisible(item);
      }
    }
    for (const page of homePages) {
      for (const item of page.controls || []) {
        if (text.includes(`heading ${item.name}`)) pushVisible(item);
      }
    }
  }

  function namedControls(text, { click = false, hover = false, dblclick = false, drag = false } = {}) {
    const action = click || hover || dblclick || drag;
    const role = action && text.match(new RegExp(`\\b(${ACTION_ROLE_WORDS})\\.?$`, "i"))?.[1]?.toLowerCase();
    const roles = action ? ACTION_ROLES : ["textbox", "searchbox"];
    const target = text
      .replace(/^.*?\b(?:double-click|click|hover|drag)\s+(?:on\s+|over\s+)?/, "")
      .replace(/\.$/, "")
      .replace(/\s+in\s+the\s+.+/, "")
      .replace(/\s+to\s+the\s+.+$/, "")
      .replace(/\s+menu$/, "");
    const label = target.replace(/^the\s+/, "").replace(new RegExp(`\\s+(?:${ACTION_LABEL_WORDS})$`), "");
    return controls.filter((item) => roles.includes(item.role) &&
      (item.name.toLowerCase() === target || ((!role || item.role === role) && item.name.toLowerCase() === label)));
  }

  let lastHover = null;
  // A click that opens a second tab, and the go-back that was recorded to compensate for it.
  let tabCount = 0;
  let skipNextBack = false;
  // Headings the tester approved from the recording. Each is checked right after its step.
  const approved = new Map((seen || []).filter((item) => Number.isInteger(item?.step) && String(item.heading || "").trim()).map((item) => [item.step, String(item.heading).trim()]));
  // The page each step reached, and the PBI sentences the tester anchored to that step.
  const landingByStep = new Map((landings || []).filter((item) => Number.isInteger(item?.step)).map((item) => [item.step, item]));
  const sectionsByStep = new Map();
  // Which expected result each step belongs to, so its checks sit under the right comment.
  const noteIndexByStep = new Map();
  for (const item of anchored || []) {
    if (!Number.isInteger(item?.step) || !item.text) continue;
    sectionsByStep.set(item.step, [...(sectionsByStep.get(item.step) || []), item.text]);
    const idx = notes.indexOf(item.text);
    if (idx >= 0 && !noteIndexByStep.has(item.step)) noteIndexByStep.set(item.step, idx);
  }
  function pageForUrl(url) {
    return pages.find((page) => page.url === url) || pageForPath(pagePath(url));
  }
  // Compare names tolerantly: ignore case, treat "&" and "and" alike, drop other punctuation,
  // and pad with spaces so a name only matches on whole-word boundaries.
  function normName(text) {
    return ` ${String(text || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
  }
  // A control is checked only if the PBI sentence for this step names it (after the tolerant
  // compare above) and it was collected on the page the step ended on. Missing names stay gaps.
  // `pageVar` is "page" for the same tab, or the variable name of a captured new tab.
  function assertSections(number, pageVar = "page") {
    const landed = landingByStep.get(number);
    const texts = sectionsByStep.get(number);
    if (!landed || !landed.url || !texts || !texts.length) return 0;
    const target = pageForUrl(landed.url);
    if (!target) return 0;
    const blob = normName(texts.join(" "));
    const landingHeading = approved.get(number);
    let added = 0;
    for (const control of target.controls || []) {
      const name = control.name || "";
      if (name.length < 4 || name === landingHeading) continue;
      if (!["heading", "link", "button", "switch", "tab"].includes(control.role) && !control.testId) continue;
      if (!blob.includes(normName(name))) continue;
      const line = visibleLine(control, pageVar);
      if (!line) continue;
      const key = `${pageVar === "page" ? "" : `${pageVar}\n`}${control.role}\n${name}`;
      if (seenVisible.has(key)) continue;
      seenVisible.add(key);
      annotated.push({ line, kind: "visible", name, own: noteIndexByStep.get(number) });
      added += 1;
    }
    return added;
  }
  function checkSeen(number) {
    const name = approved.get(number);
    if (!name) return;
    annotated.push({
      line: `await expect(page.getByRole('heading', { name: ${jsString(name)}, exact: true }).first()).toBeVisible();`,
      kind: "seen",
      name,
    });
  }
  for (const [index, step] of (steps || []).entries()) {
    const number = index + 1;
    if (number > 1) checkSeen(number - 1);
    // Only the step straight after a new-tab click is a candidate to drop.
    const skipBack = skipNextBack;
    skipNextBack = false;
    const ids = controlIds(step);
    const opening = step.match(/^open\s+(https?:\/\/\S+?)\.?$/i)?.[1];
    if (opening) {
      if (index === 0 && opening === firstUrl) continue;
      if (!pages.some((page) => page.url === opening)) {
        issue(number, "Open only an address listed in handoff.md.");
        continue;
      }
      annotated.push({ line: `await page.goto(${jsString(opening)});`, kind: "action", step, n: number });
      lastHover = null;
      assertSections(number);
      continue;
    }
    if (/<value>/i.test(step)) {
      issue(number, "Replace <value> with the test value to type or choose.");
      continue;
    }
    if (/^(?:go|navigate)\s+forward\.?$|^(?:click|press|use)\s+(?:the\s+)?(?:browser'?s?\s+)?forward(?:\s+button)?\.?$/i.test(step.trim())) {
      annotated.push({ line: "await page.goForward();", kind: "action", step, n: number });
      continue;
    }
    if (/^(?:on .+?,\s*)?(?:look for|verify|check)\b/i.test(step)) {
      observations.push({ number, step });
      continue;
    }
    // Drop helper notes like "(exact name...)" only. Keep name parts such as (APLD).
    const bare = step.replace(/\[[^\]]+\]/g, "")
      .replace(/\([^)]*\b(?:exact|not|e\.g\.|i\.e\.|ie)\b[^)]*\)/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/\s+\./g, ".")
      .trim();
    // Browser chrome is not a collected control. Match the same wording the handoff uses.
    if (/^(?:on .+?,\s*)?(?:(?:click|press|use|select)\s+(?:on\s+)?(?:the\s+)?)?(?:browser'?s?\s+)?back(?:\s+button)?(?:\s+in\s+the\s+browser)?\.?$/i.test(bare) ||
        /^(?:on .+?,\s*)?(?:go|navigate|return)\s+back(?:\s+(?:in\s+the\s+browser|to\s+the\s+(?:previous|home)\s+page|using\s+the\s+browser(?:'s)?\s+back\s+button))?\.?$/i.test(bare)) {
      // After a new-tab click the main page never moved, so this go-back would land on the wrong page.
      if (skipBack) continue;
      annotated.push({ line: "await page.goBack();", kind: "action", step, n: number });
      continue;
    }
    const [id] = ids;
    const text = bare.toLowerCase();
    const click = /^(?:on .+?,\s*)?click\b/.test(text);
    const hover = /^(?:on .+?,\s*)?hover\b/.test(text);
    const dblclick = /^(?:on .+?,\s*)?double-click\b/.test(text);
    const drag = /^(?:on .+?,\s*)?drag\b/.test(text);
    const press = bare.match(/^(?:on .+?,\s*)?press\s+(Enter|Escape|Tab|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End)\b/i);
    const dialog = bare.match(/^(accept|dismiss)\s+the\s+(\w+)\s+dialog\.?$/i);
    const value = typedValue(step);
    const credential = credentialKind(value);
    if (step.includes("${") && (!credential || step.split("${").length !== 2)) {
      issue(number, "Only ${QA_USER_ID} and ${QA_PASSWORD} are allowed as complete Enter values. A PBI number may be added, as in ${QA_USER_ID_7900}.");
      continue;
    }
    const chosen = chosenValue(step);
    if (ids.length > 1 || [click, hover, dblclick, drag, Boolean(press), value, chosen].filter(Boolean).length > 1 ||
        /\b(?:and|then)\s+(?:click|hover|double-click|drag|press|enter|fill|choose|select)\b/.test(text)) {
      issue(number, "Split this into one action per step.");
      continue;
    }
    const nextDialog = String(steps[index + 1] || "").match(/^(accept|dismiss)\s+the\s+\w+\s+dialog\.?$/i);
    const dialogLine = nextDialog
      ? `page.once('dialog', dialog => dialog.${nextDialog[1].toLowerCase() === "dismiss" ? "dismiss" : "accept"}());`
      : "";
    if (id && !byId.has(id)) {
      issue(number, "Control id not collected. Check screens.json or collect again.", ` [${id}]`);
      continue;
    }
    const waited = bare.match(/^(?:wait|pause)(?:\s+for)?\s+(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|secs?|s)\.?$/i);
    if (waited) {
      const amount = Number(waited[1]);
      const ms = /^(?:milliseconds?|ms)$/i.test(waited[2]) ? Math.round(amount) : Math.round(amount * 1000);
      if (!(ms > 0) || ms > 120000) issue(number, "Wait from 1 millisecond up to 120 seconds.");
      else annotated.push({ line: `await new Promise(r => setTimeout(r, ${ms})); // wait`, kind: "action", step, n: number });
      continue;
    }
    if (dialog) {
      continue;
    }
    const closeTab = bare.match(/^(?:on .+?,\s*)?close\s+(?:the\s+)?(new|extra|second|original|first|main|previous)\s+(?:browser\s+)?tab\.?$/i);
    if (closeTab) {
      const which = /^(?:new|extra|second)$/i.test(closeTab[1]) ? "new" : "original";
      annotated.push({
        line: which === "new" ? "await closeExtraTab();" : "await keepOriginalTab();",
        kind: "action",
        step,
        n: number,
      });
      continue;
    }
    if (press) {
      lastHover = null;
      if (dialogLine) annotated.push({ line: dialogLine, kind: "guard" });
      const key = press[1];
      const on = bare.match(/\bon the (.+)$/i);
      if (on) {
        const matches = namedControls(on[1].toLowerCase(), { click: true });
        if (matches.length !== 1) {
          issue(number, "No matching control. Copy its name and [id] from handoff.md or collect it again.");
          continue;
        }
        annotated.push({ line: `await ${actionTarget(matches[0])}.press(${jsString(key)});`, kind: "action", step, n: number });
      } else {
        annotated.push({ line: `await page.keyboard.press(${jsString(key)});`, kind: "action", step, n: number });
      }
      continue;
    }
    if (!click && !hover && !dblclick && !drag && !value && !chosen) {
      issue(number, "Use Click, Hover, Double-click, Drag, Press, Wait for 5 seconds, Enter <value> in <field>, or Choose <value> [id]. See handoff.md.");
      continue;
    }
    const targetText = value ? text.replace(/^.*?\bin\s+/, "") : text;
    let matches = id ? byId.get(id) : namedControls(targetText, { click, hover, dblclick, drag });
    if (!matches.length && (click || hover)) {
      // An older screen may have stored the open option list as the combobox name.
      const label = targetText
        .replace(/^.*?\b(?:click|hover)\s+(?:on\s+|over\s+)?/, "")
        .replace(/\.$/, "")
        .replace(/^the\s+/, "")
        .replace(/\s+combobox$/, "");
      matches = controls.filter((item) => item.role === "combobox" && label &&
        (item.name.toLowerCase() === label || item.name.toLowerCase().startsWith(`${label} `) || label.startsWith(`${item.name.toLowerCase()} `)));
    }
    if (!matches.length) {
      issue(number, "No matching control. Copy its name and [id] from handoff.md or collect it again.");
      continue;
    }
    const named = matches.filter((item) => item.name && targetText.includes(item.name.toLowerCase()));
    let candidates = named.length ? named : matches;
    if (new Set(candidates.map(actionTarget)).size !== 1) {
      // Prefer the spelling from the reply when names differ only by case (Assessments vs ASSESSMENTS).
      const exact = candidates.filter((item) => item.name && bare.includes(item.name));
      if (exact.length && new Set(exact.map(actionTarget)).size === 1) candidates = exact;
    }
    if (new Set(candidates.map(actionTarget)).size !== 1) {
      // A survey repeats Yes, No, and Select. The step already names the role.
      const roleWord = bare.match(new RegExp(`\\b(${ACTION_ROLE_WORDS})\\.?$`, "i"))?.[1]?.toLowerCase();
      const sameName = candidates.every(item => item.name.toLowerCase() === candidates[0].name.toLowerCase());
      const roleMatches = roleWord ? candidates.filter(item => item.role === roleWord) : [];
      if (roleWord && sameName && roleMatches.length) candidates = [{ role: roleWord, name: roleMatches[0].name }];
    }
    if (new Set(candidates.map(actionTarget)).size !== 1) {
      issue(number, "More than one control matches. Include its exact name and [id].");
      continue;
    }
    const match = candidates[0];
    const target = actionTarget(match);
    if (dialogLine && (click || dblclick || drag)) annotated.push({ line: dialogLine, kind: "guard" });
    if (hover) {
      if (!["button", "link", "switch", "tab", "menuitem", "menuitemradio", "menuitemcheckbox", "option", "combobox"].includes(match.role)) {
        issue(number, "Hover a link, button, menu item, option, or combobox from handoff.md.");
        continue;
      }
      // Top-level nav items often share a name with the dropdown entry.
      if (match.role === "link") {
        annotated.push({ line: `await hoverNav(${jsString(match.name)});`, kind: "action", step, n: number });
      } else {
        annotated.push({ line: `await page.getByRole(${jsString(match.role)}, { name: ${jsString(match.name)}, exact: true }).hover();`, kind: "action", step, n: number });
        annotated.push({ line: "await new Promise(r => setTimeout(r, 600));", kind: "guard" });
      }
      lastHover = match.name.toLowerCase();
    } else if (dblclick) {
      lastHover = null;
      annotated.push({ line: `await ${target}.dblclick();`, kind: "action", step, n: number });
    } else if (drag) {
      lastHover = null;
      const destText = text.replace(/^.*?\bto the\s+/, "");
      const dest = namedControls(destText, { drag: true });
      if (dest.length !== 1) {
        issue(number, "No matching drop target. Copy its name from handoff.md or collect it again.");
        continue;
      }
      annotated.push({ line: `await ${target}.dragTo(${actionTarget(dest[0])});`, kind: "action", step, n: number });
    } else if (click) {
      const homes = id ? [...new Set(matches.map((item) => item.url))]
        : pages.filter((page) => page.controls?.some((item) =>
          item.role === match.role && item.name === match.name)).map((page) => page.url);
      // After hovering ADEConnect, click the open menu entry (usually the last match).
      const menuItem = lastHover && lastHover === match.name.toLowerCase();
      lastHover = null;
      const clickCall = menuItem ? `clickNavOrMenu(${jsString(match.name)})` : `${target}.click()`;
      if (landingByStep.get(number)?.newTab) {
        // The link opens a second tab. Capture it, check it there, then close it.
        const tab = `tab${(tabCount += 1)}`;
        annotated.push({ line: `const ${tab}Open = page.context().waitForEvent('page');`, kind: "guard" });
        annotated.push({ line: `await ${clickCall};`, kind: "action", step, n: number });
        annotated.push({ line: `const ${tab} = await ${tab}Open;`, kind: "guard" });
        annotated.push({ line: `await ${tab}.waitForLoadState();`, kind: "guard" });
        const added = assertSections(number, tab);
        annotated.push({ line: `await ${tab}.close();`, kind: "guard" });
        if (!added && sectionsByStep.has(number)) {
          gaps.push(`Step ${number} opens a new tab, but its required section was not captured there. Record that page again so the check can be added.`);
        }
        skipNextBack = true;
      } else {
        if (homes.length === 1) assertPath(pagePath(homes[0]));
        annotated.push({
          line: menuItem ? `await clickNavOrMenu(${jsString(match.name)});` : `await ${target}.click();`,
          kind: "action",
          step,
          n: number,
        });
        assertAfterClick(step, match);
        assertSections(number);
      }
    } else if (chosen && match.role === "combobox") {
      lastHover = null;
      // A wizard reuses one dropdown id. The question name picks the one on screen.
      const namedHere = Boolean(match.name) && bare.toLowerCase().includes(match.name.toLowerCase());
      const chooseTarget = sharedId(match, matches) && namedHere
        ? `page.getByRole('combobox', { name: ${jsString(match.name)}, exact: true })`
        : target;
      annotated.push({ line: `await ${chooseTarget}.selectOption({ label: ${jsString(chosen)} });`, kind: "action", step, n: number });
    } else if (credential) {
      lastHover = null;
      const origin = loginOrigin(candidates);
      if (!origin || match.role !== "textbox") {
        issue(number, "Use a sign-in text field collected on one HTTPS site or localhost.");
        continue;
      }
      loginFields.add(credential.role);
      annotated.push({ line: `await page.waitForURL(url => url.origin === ${jsString(origin)});`, kind: "guard" });
      const field = credential.role === "password"
        ? `${target}.and(page.locator('input[type="password"]'))`
        : target;
      const source = credential.env === "QA_USER_ID" || credential.env === "QA_PASSWORD"
        ? credential.role
        : `process.env.${credential.env}`;
      annotated.push({ line: `await ${field}.fill(${source});`, kind: "action", step, n: number });
    } else if (value && ["textbox", "searchbox"].includes(match.role)) {
      lastHover = null;
      annotated.push({ line: `await ${target}.fill(${jsString(value)});`, kind: "action", step, n: number });
    } else {
      issue(number, "Use Enter for a text field or Choose for a native dropdown.");
    }
  }

  checkSeen((steps || []).length);
  const lastPath = expectedPaths[expectedPaths.length - 1];
  if (lastPath && ![...asserted].some((item) => item.endsWith(lastPath) || lastPath.endsWith(item))) {
    annotated.push({
      line: urlLine(lastPath),
      kind: "url",
      path: lastPath,
    });
  }

  const finalPage = lastPath
    ? pages.find((page) => page.url.includes(lastPath))
    : pages.find((page) => page.url === firstUrl);
  for (const control of finalPage?.controls || []) {
    if (!control.name) continue;
    if (control.name.length < 8 && !expectedText.includes(`${control.role} ${control.name}`)) continue;
    if (!expectedText.includes(control.name)) continue;
    const line = visibleLine(control);
    if (!line) continue;
    const key = `${control.role}\n${control.name}`;
    if (seenVisible.has(key)) continue;
    seenVisible.add(key);
    annotated.push({ line, kind: "visible", name: control.name });
  }

  for (const item of annotated) {
    if (item.n || typeof item.step !== "string") continue;
    const n = (steps || []).indexOf(item.step);
    if (n >= 0) item.n = n + 1;
  }

  const assertions = annotated.filter((item) => item.kind === "url" || item.kind === "visible" || item.kind === "seen");
  for (const { number, step } of observations) {
    if (!assertions.some((item) => step.includes(item.name || item.path))) {
      issue(number, "No matching automated check. Check the expected results and collected controls.");
    }
  }
  return {
    lines: annotated.map((item) => item.line), gaps, sections: groupLines(annotated, notes, checks),
    plays: playList(annotated),
    issues, hasStart: Boolean(firstUrl), hasLogin: loginFields.size === loginInputs.size,
    actions: annotated.filter((item) => item.kind === "action").length,
    assertions: assertions.length,
  };
}

function unquote(token) {
  return String(token || "").slice(1, -1)
    .replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\'/g, "'").replace(/\\\\/g, "\\");
}

function quotedIn(line, pattern) {
  const match = line.match(pattern);
  return match ? unquote(match[1]) : null;
}

// The generated line is kept for checks. The run itself follows this action.
function actionOf(line) {
  const named = line.match(/getByRole\('([a-zA-Z]+)', \{ name: ('(?:\\'|[^'])*')(?:, exact: true)?\s*\}/);
  const testId = line.match(/getByTestId\(('(?:\\'|[^'])*')\)/);
  const box = line.match(/locator\(('(?:\\'|[^'])*')\)/);
  let target = null;
  if (named) target = { role: named[1], name: unquote(named[2]), exact: line.includes("exact: true") };
  else if (testId) target = { testId: unquote(testId[1]), testAttr: "data-testid" };
  else if (box) {
    const value = unquote(box[1]);
    const id = value.match(/^\[id="([\s\S]*)"\]$/) || value.match(/^\[name="([\s\S]*)"\]$/)
      || value.match(/^\[data-test="([\s\S]*)"\]$/) || value.match(/^\[id\$="--([\s\S]*)"\]$/);
    if (id) {
      const testAttr = value.startsWith("[id$=") ? "id-suffix" : value.startsWith("[id=") ? "id" : value.startsWith("[name=") ? "name" : "data-test";
      target = { testId: id[1], testAttr };
    }
  }
  if (/\/\/ wait\s*$/.test(line)) {
    const ms = Number(line.match(/setTimeout\(r, (\d+)\)/)?.[1]);
    return ms > 0 ? { op: "wait", ms } : null;
  }
  if (/closeExtraTab\(/.test(line)) return { op: "closeTab", which: "new" };
  if (/keepOriginalTab\(/.test(line)) return { op: "closeTab", which: "original" };
  if (/page\.goto\(/.test(line)) {
    const url = quotedIn(line, /goto\(('(?:\\'|[^'])*')\)/);
    return url ? { op: "open", url } : null;
  }
  if (/page\.goBack\(/.test(line)) return { op: "back" };
  if (/page\.goForward\(/.test(line)) return { op: "forward" };
  if (/page\.once\('dialog'/.test(line)) return { op: "dialog", action: /dismiss/.test(line) ? "dismiss" : "accept" };
  if (/page\.keyboard\.press\(/.test(line)) {
    const key = quotedIn(line, /press\(('(?:\\'|[^'])*')\)/);
    return key ? { op: "press", key } : null;
  }
  if (/hoverNav\(/.test(line)) {
    const name = quotedIn(line, /hoverNav\(('(?:\\'|[^'])*')\)/);
    return name ? { op: "hover", role: "link", name, exact: true } : null;
  }
  if (/clickNavOrMenu\(/.test(line)) {
    const name = quotedIn(line, /clickNavOrMenu\(('(?:\\'|[^'])*')\)/);
    return name ? { op: "click", role: "link", name, exact: true, menu: true } : null;
  }
  if (!target) return null;
  if (/\.hover\(\)/.test(line)) return { op: "hover", ...target };
  if (/\.dblclick\(\)/.test(line)) return { op: "dblclick", ...target };
  if (/\.press\(/.test(line)) {
    const key = quotedIn(line, /press\(('(?:\\'|[^'])*')\)/);
    return key ? { op: "press", key, ...target } : null;
  }
  if (/\.dragTo\(/.test(line)) {
    const dest = line.match(/dragTo\(page\.getByRole\('([a-zA-Z]+)', \{ name: ('(?:\\'|[^'])*')/);
    return dest ? { op: "drag", ...target, toRole: dest[1], toName: unquote(dest[2]) } : null;
  }
  if (/\.click\(\)/.test(line)) return { op: "click", ...target };
  if (/\.fill\(/.test(line)) {
    const env = line.match(/\.fill\((process\.env\.(QA_(?:USER_ID|PASSWORD)(?:_\d{1,15})?)|userId|password)\)/);
    const literal = line.match(/\.fill\(('(?:\\'|[^'])*')\)/);
    if (env) {
      const name = env[1] === "userId" ? "QA_USER_ID" : env[1] === "password" ? "QA_PASSWORD" : env[2];
      return { op: "fill", ...target, env: name };
    }
    if (literal) return { op: "fill", ...target, value: unquote(literal[1]) };
  }
  if (/selectOption\(\{ label: /.test(line)) {
    const label = quotedIn(line, /label: ('(?:\\'|[^'])*')/);
    return label ? { op: "choose", ...target, value: label } : null;
  }
  if (/toBeVisible\(\)/.test(line)) return { op: "see", ...target, ...( /tab\d+\./.test(line) ? { on: "tab" } : {}) };
  if (/toHaveURL\(/.test(line)) {
    const path = line.match(/toHaveURL\(\/(.+)\/\);/);
    return path ? { op: "url", path: path[1] } : null;
  }
  return null;
}

export function playList(annotated) {
  const ops = [];
  let origin = null;
  let newTab = false;
  for (const item of annotated || []) {
    const line = item.line || "";
    if (/waitForURL\(/.test(line)) {
      const next = quotedIn(line, /=== ('(?:\\'|[^'])*')/);
      if (next) origin = next;
      continue;
    }
    if (/waitForEvent\('page'\)/.test(line)) {
      newTab = true;
      continue;
    }
    const op = actionOf(line);
    if (!op) continue;
    if (op.op === "fill" && op.env && origin) op.origin = origin;
    if (op.op === "click" && newTab) {
      op.newTab = true;
      newTab = false;
    }
    ops.push({ n: item.n || 0, ...op, follow: !item.n });
  }
  let current = 0;
  for (const op of ops) {
    if (op.n) current = op.n;
    else if (op.follow && current) op.n = current;
    delete op.follow;
  }
  const first = ops.find((op) => op.n)?.n;
  if (first) {
    for (const op of ops) {
      if (op.n) break;
      op.n = first;
    }
  }
  return ops;
}
