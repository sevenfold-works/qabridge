function jsString(value) {
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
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
  return `page.locator(${jsString(`[data-test="${control.testId}"]`)})`;
}

function typedValue(step) {
  const match = String(step).match(/\b(?:enter|type|fill)\s+(.+?)\s+in\b/i);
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
  const byId = new Map();
  for (const page of pages) {
    for (const control of page.controls || []) {
      if (!control.testId) continue;
      const list = byId.get(control.testId) || [];
      list.push({ ...control, url: page.url });
      byId.set(control.testId, list);
    }
  }
  return { pages, byId };
}

function pagePath(url) {
  return String(url || "").replace(/^https?:\/\/[^/]+/, "");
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

export function actionsFromWalk({ steps, screens, expected, checks }) {
  const { pages, byId } = indexControls(screens);
  const annotated = [];
  const gaps = [];
  const asserted = new Set();
  const notes = expected || [];
  const expectedText = notes.join("\n");
  const expectedPaths = [...expectedText.matchAll(/\/[A-Za-z0-9][A-Za-z0-9./_-]*\.html/g)].map((match) => match[0]);
  const firstUrl = pages.find((page) => String(page.url).startsWith("http"))?.url;
  if (firstUrl) annotated.push({ line: `await page.goto(${jsString(firstUrl)});`, kind: "goto" });

  function assertPath(path) {
    if (!path || asserted.has(path)) return;
    if (!expectedPaths.some((item) => path.endsWith(item) || item.endsWith(path))) return;
    asserted.add(path);
    annotated.push({
      line: `await expect(page).toHaveURL(/${path.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}/);`,
      kind: "url",
      path,
    });
  }

  for (const step of steps || []) {
    const ids = controlIds(step);
    if (ids.length === 0) continue;
    const click = /\bclick\b/i.test(step);
    const value = typedValue(step);
    for (const testId of ids) {
      const matches = byId.get(testId);
      if (!matches?.length) {
        gaps.push(`The control [${testId}] was not in the locator walk.`);
        continue;
      }
      const urls = [...new Set(matches.map((item) => item.url))];
      if (click) {
        if (urls.length === 1) assertPath(pagePath(urls[0]));
        annotated.push({ line: `await ${locator(matches[0])}.click();`, kind: "action", step });
        continue;
      }
      if (value && ids.length === 1) {
        annotated.push({ line: `await ${locator(matches[0])}.fill(${jsString(value)});`, kind: "action", step });
        continue;
      }
      gaps.push(`No typed value was given for [${testId}].`);
    }
  }

  const lastPath = expectedPaths[expectedPaths.length - 1];
  if (lastPath && ![...asserted].some((item) => item.endsWith(lastPath) || lastPath.endsWith(item))) {
    annotated.push({
      line: `await expect(page).toHaveURL(/${lastPath.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}/);`,
      kind: "url",
      path: lastPath,
    });
  }

  const finalPage = lastPath
    ? pages.find((page) => page.url.includes(lastPath))
    : pages.find((page) => page.url === firstUrl);
  for (const control of finalPage?.controls || []) {
    if (!control.name || control.name.length < 8) continue;
    if (!expectedText.includes(control.name)) continue;
    const line = visibleLine(control);
    if (!line) continue;
    annotated.push({ line, kind: "visible", name: control.name });
  }

  const kept = annotated.filter((item) => item.line.startsWith("await "));
  return { lines: kept.map((item) => item.line), gaps, sections: groupLines(kept, notes, checks) };
}
