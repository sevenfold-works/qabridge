import { loginInputs, loginOrigin } from "./credentials.js";

function jsString(value) {
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r").replace(/\n/g, "\\n")}'`;
}

function visibleLine(control) {
  if (control.role === "heading") {
    return `await expect(page.getByRole('heading', { name: ${jsString(control.name)} })).toBeVisible();`;
  }
  if (control.testId) return `await expect(${locator(control)}).toBeVisible();`;
  if (!control.role) return "";
  return `await expect(page.getByRole(${jsString(control.role)}, { name: ${jsString(control.name)}, exact: true })).toBeVisible();`;
}

function locator(control) {
  const id = jsString(control.testId);
  if (control.testAttr === "data-testid") return `page.getByTestId(${id})`;
  if (control.testAttr === "id") return `page.locator(${jsString(`[id="${control.testId}"]`)})`;
  if (control.testAttr === "name") return `page.locator(${jsString(`[name="${control.testId}"]`)})`;
  if (control.testAttr === "id-suffix") return `page.locator(${jsString(`[id$="--${control.testId}"]`)})`;
  return `page.locator(${jsString(`[data-test="${control.testId}"]`)})`;
}

function actionTarget(control) {
  if (control.testId) return locator(control);
  if (!control.role) return "";
  return `page.getByRole(${jsString(control.role)}, { name: ${jsString(control.name)}, exact: true })`;
}

function typedValue(step) {
  const match = String(step).match(/\b(?:enter|type|fill)\s+(.+?)\s+in\b/i);
  if (!match) return null;
  const value = match[1].trim().replace(/^the\s+/i, "");
  if (/^(a|an)\s+/i.test(value) || /^valid\b/i.test(value)) return null;
  return value;
}

function chosenValue(step) {
  const match = String(step).match(/\b(?:choose|select)\s+(.+?)\s+\[/i);
  if (!match) return null;
  const value = match[1].trim().replace(/^the\s+/i, "");
  if (/^(a|an)\s+/i.test(value) || /^valid\b/i.test(value)) return null;
  return value;
}

function controlIds(step) {
  return [...String(step).matchAll(/\[([^\]\s]+)\]/g)].map((match) => match[1]);
}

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

function groupLines(annotated, expected, checks) {
  const notes = expected || [];
  const owners = annotated.map(() => -1);
  const unique = uniqueWords(notes);
  annotated.forEach((item, index) => {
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
    return [{ comments: [...notes, ...(checks || [])], lines: annotated.map((item) => item.line) }];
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
      });
      return;
    }
    current.lines.push(item.line);
  });

  const used = new Set(sections.map((section) => section.owner).filter((owner) => owner >= 0));
  for (let index = 0; index < notes.length; index += 1) {
    if (!used.has(index)) sections.push({ owner: index, comments: [notes[index]], lines: [], hay: notes[index] });
  }

  const leftovers = [];
  for (const check of checks || []) {
    const hays = sections.map((section) => `${section.hay}\n${section.lines.join("\n")}`);
    const index = bestIndex(check, hays, uniqueWords(hays));
    if (index >= 0 && matchScore(hays[index], check, uniqueWords(hays)) >= 10) sections[index].comments.push(check);
    else leftovers.push(check);
  }
  if (leftovers.length) sections.push({ comments: leftovers, lines: [] });
  return sections.map((section) => ({ comments: section.comments, lines: section.lines }));
}

export function actionsFromWalk({ steps, screens, expected, checks, seen = [] }) {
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
  if (firstUrl) annotated.push({ line: `await page.goto(${jsString(firstUrl)});`, kind: "goto" });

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

  function namedControls(text, { click = false, hover = false } = {}) {
    const role = (click || hover) && text.match(/\b(link|button|switch|tab)\.?$/i)?.[1];
    const roles = (click || hover) ? ["button", "link", "switch", "tab"] : ["textbox", "searchbox"];
    const target = text
      .replace(/^.*?\b(?:click|hover)\s+(?:on\s+|over\s+)?/, "")
      .replace(/\.$/, "")
      .replace(/\s+in\s+the\s+.+/, "")
      .replace(/\s+menu$/, "");
    const label = target.replace(/^the\s+/, "").replace(/\s+(?:link|button|switch|tab|field|textbox|searchbox|menu)$/, "");
    return controls.filter((item) => roles.includes(item.role) &&
      (item.name.toLowerCase() === target || ((!role || item.role === role) && item.name.toLowerCase() === label)));
  }

  let lastHover = null;
  // Headings the tester approved from the recording. Each is checked right after its step.
  const approved = new Map((seen || []).filter((item) => Number.isInteger(item?.step) && String(item.heading || "").trim()).map((item) => [item.step, String(item.heading).trim()]));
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
    const ids = controlIds(step);
    const opening = step.match(/^open\s+(https?:\/\/\S+?)\.?$/i)?.[1];
    if (opening) {
      if (index === 0 && opening === firstUrl) continue;
      if (!pages.some((page) => page.url === opening)) {
        issue(number, "Open only an address listed in handoff.md.");
        continue;
      }
      annotated.push({ line: `await page.goto(${jsString(opening)});`, kind: "action", step });
      lastHover = null;
      continue;
    }
    if (/<value>/i.test(step)) {
      issue(number, "Replace <value> with the test value to type or choose.");
      continue;
    }
    if (/^(?:go|navigate)\s+forward\.?$|^(?:click|press|use)\s+(?:the\s+)?(?:browser'?s?\s+)?forward(?:\s+button)?\.?$/i.test(step.trim())) {
      annotated.push({ line: "await page.goForward();", kind: "action", step });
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
      annotated.push({ line: "await page.goBack();", kind: "action", step });
      continue;
    }
    const [id] = ids;
    const text = bare.toLowerCase();
    const click = /^(?:on .+?,\s*)?click\b/.test(text);
    const hover = /^(?:on .+?,\s*)?hover\b/.test(text);
    const value = typedValue(step);
    const credential = loginInputs.get(value);
    if (step.includes("${") && (!credential || step.split("${").length !== 2)) {
      issue(number, "Only ${QA_USER_ID} and ${QA_PASSWORD} are allowed as complete Enter values.");
      continue;
    }
    const chosen = chosenValue(step);
    if (ids.length > 1 || [click, hover, value, chosen].filter(Boolean).length > 1 ||
        /\b(?:and|then)\s+(?:click|hover|enter|fill|choose|select)\b/.test(text)) {
      issue(number, "Split this into one action per step.");
      continue;
    }
    if (id && !byId.has(id)) {
      issue(number, "Control id not collected. Check screens.json or collect again.", ` [${id}]`);
      continue;
    }
    if (!click && !hover && !value && !chosen) {
      issue(number, "Use Click, Hover, Enter <value> in <field>, or Choose <value> [id]. See handoff.md.");
      continue;
    }
    const targetText = value ? text.replace(/^.*?\bin\s+/, "") : text;
    const matches = id ? byId.get(id) : namedControls(targetText, { click, hover });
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
      issue(number, "More than one control matches. Include its exact name and [id].");
      continue;
    }
    const match = candidates[0];
    const target = actionTarget(match);
    if (hover) {
      if (!["button", "link", "switch", "tab"].includes(match.role)) {
        issue(number, "Hover a link or button from handoff.md.");
        continue;
      }
      // Top-level nav items often share a name with the dropdown entry.
      annotated.push({ line: `await hoverNav(${jsString(match.name)});`, kind: "action", step });
      lastHover = match.name.toLowerCase();
    } else if (click) {
      const homes = id ? [...new Set(matches.map((item) => item.url))]
        : pages.filter((page) => page.controls?.some((item) =>
          item.role === match.role && item.name === match.name)).map((page) => page.url);
      if (homes.length === 1) assertPath(pagePath(homes[0]));
      // After hovering ADEConnect, click the open menu entry (usually the last match).
      const menuItem = lastHover && lastHover === match.name.toLowerCase();
      lastHover = null;
      annotated.push({
        line: menuItem ? `await clickNavOrMenu(${jsString(match.name)});` : `await ${target}.click();`,
        kind: "action",
        step,
      });
      assertAfterClick(step, match);
    } else if (chosen && match.role === "combobox") {
      lastHover = null;
      annotated.push({ line: `await ${target}.selectOption({ label: ${jsString(chosen)} });`, kind: "action", step });
    } else if (credential) {
      lastHover = null;
      const origin = loginOrigin(candidates);
      if (!origin || match.role !== "textbox") {
        issue(number, "Use a sign-in text field collected on one HTTPS site or localhost.");
        continue;
      }
      loginFields.add(credential);
      annotated.push({ line: `await page.waitForURL(url => url.origin === ${jsString(origin)});`, kind: "guard" });
      const field = credential === "password"
        ? `${target}.and(page.locator('input[type="password"]'))`
        : target;
      annotated.push({ line: `await ${field}.fill(${credential});`, kind: "action", step });
    } else if (value && ["textbox", "searchbox"].includes(match.role)) {
      lastHover = null;
      annotated.push({ line: `await ${target}.fill(${jsString(value)});`, kind: "action", step });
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

  const assertions = annotated.filter((item) => item.kind === "url" || item.kind === "visible" || item.kind === "seen");
  for (const { number, step } of observations) {
    if (!assertions.some((item) => step.includes(item.name || item.path))) {
      issue(number, "No matching automated check. Check the expected results and collected controls.");
    }
  }
  return {
    lines: annotated.map((item) => item.line), gaps, sections: groupLines(annotated, notes, checks),
    issues, hasStart: Boolean(firstUrl), hasLogin: loginFields.size === loginInputs.size,
    actions: annotated.filter((item) => item.kind === "action").length,
    assertions: assertions.length,
  };
}
