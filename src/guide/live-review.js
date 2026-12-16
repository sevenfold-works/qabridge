// Live evidence is for a human, not an executable action list. The site policy
// supplies public labels and paths. Never use a PBI to expand the network scope.
const key = text => text.trim().replace(/\s+/g, " ").toLowerCase();
const includes = (list, text) => list.some(item => key(item) === key(text));
const label = value => value.trim().replace(/^["“']|["”']$/g, "").replace(/\s+/g, " ");
const publicLabel = value => /^[a-z][a-z '&!-]{0,59}$/i.test(value) &&
  !/\b(?:password|passcode|secret|token|pin|otp|mfa|username|email|address|phone)\b/i.test(value);

function criteria(draft) {
  const source = draft.acceptance ?? draft.text.split(/^\s*(?:#+\s*)?acceptance criteria\b\s*:?\s*/im).at(-1);
  return source.split(/\r?\n|(?=\bLevel \d+\. )/).map(s => s.trim()).filter(Boolean);
}

function parse(line) {
  if (line.length > 280) return;
  const clause = line.replace(/\s+/g, " ").replace(/^(?:level \d+\.|\d+[.)]|[-*•])\s*/i, "")
    .replace(/^when (?:I |the user )?/i, "").replace(/\.$/, "");
  const action = clause.match(/^(?:click(?:s|ing)?|select(?:s|ing)?|press(?:es|ing)?) (?:the )?(.+?) (link|button|menu item)[,.:]? (.+)$/i);
  if (!action) return;
  const [, rawName, role, result] = action;
  const route = result.match(/^(?:opens|returns to) (\/[\w-]+(?:\.htm)?) and /i);
  const expectation = result.slice(route?.[0].length ?? 0).replace(/^(?:then )?(?:I |the user )?(?:should )?/i, "");
  const title = expectation.match(/^(?:sees?|shows?|displays?|expect) (?:the )?heading:?\s+(.+)$/i);
  if (!title) return;
  const name = label(rawName);
  const heading = label(title[1]);
  if (!publicLabel(name) || !publicLabel(heading)) return;
  return { name, role: key(role).replace(" ", ""), path: route?.[1], heading };
}

// Only offer narrowly parsed UI labels for opt-in. Do not copy the whole
// sentence, any form data, or an arbitrary URL into a browser document.
export function extraLabels(draft, profile) {
  const names = [], headings = [];
  for (const line of criteria(draft)) {
    const rule = parse(line);
    if (!rule) continue;
    for (const [list, known, value] of [[names, profile.names, rule.name], [headings, profile.headings, rule.heading]]) {
      if (list.length < 40 && !includes(known, value) && !includes(list, value)) list.push(value);
    }
  }
  return { names, headings };
}

export function liveJourney(events, target, useLabels = false) {
  const visits = [], gaps = [];
  const pending = new Map();
  const loading = new Map();
  function end(tab) {
    const action = pending.get(tab);
    if (action) {
      visits.push({ id: action.id, tab, action, heading: "No result recorded", summary: "", incomplete: true });
      gaps.push(`Event ${action.id}: no resulting heading or page was recorded.`);
    }
    pending.delete(tab);
    loading.delete(tab);
  }
  for (const e of events) {
    if (e.type === "pause") {
      for (const tab of pending.keys()) end(tab);
      loading.clear();
    } else if (e.type === "close") end(e.tab);
    else if (e.type === "gap") {
      gaps.push(`Event ${e.id}: ${e.reason}`);
      end(e.tab);
    } else if (["click", "back", "forward"].includes(e.type)) {
      end(e.tab);
      const action = { type: e.type, id: e.id };
      if (e.type === "click") {
        Object.assign(action, { role: e.role, value: e.name });
        if (!e.name) gaps.push(`Event ${e.id}: ${e.role} label withheld.`);
        if (e.ambiguous) {
          action.ambiguous = true;
          gaps.push(`Event ${e.id}: several visible controls share this label.`);
        }
      }
      pending.set(e.tab, action);
    } else if (e.type === "state") {
      // A route can render before its heading. Replace only an unresolved
      // state on this same document, never a known heading or another tab.
      const prior = loading.get(e.tab);
      loading.delete(e.tab);
      if (prior && prior.url === e.url && e.update && !e.unknown) {
        prior.initial = prior.id;
        prior.id = e.id;
        prior.heading = e.heading;
        delete prior.unknown;
        continue;
      }
      const action = pending.get(e.tab) ?? { id: e.id, type: "visit" };
      pending.delete(e.tab);
      const visit = { id: e.id, tab: e.tab, action, heading: e.heading, url: e.url, summary: new URL(e.url).pathname };
      if (e.unknown || e.heading === "Heading not recorded") {
        visit.unknown = true;
        loading.set(e.tab, visit);
      }
      visits.push(visit);
    }
  }
  for (const tab of pending.keys()) end(tab);
  visits.sort((a, b) => a.id - b.id);
  return { target, format: 2, useLabels, visits, gaps };
}

function compare(rule, visits, path) {
  const found = visits.filter(v => v.action.type === "click" && v.action.role === rule.role &&
    v.action.value && key(v.action.value) === key(rule.name));
  const notes = [], differences = [];
  if (!found.length) notes.push("No matching recorded action. Check the original PBI or link a visit.");
  for (const v of found) {
    if (v.action.ambiguous) {
      notes.push(`Event ${v.action.id}: the control name was ambiguous.`);
      continue;
    }
    if (v.incomplete || v.unknown) notes.push(`Event ${v.id}: no readable result heading.`);
    if (v.incomplete) continue;
    if (path && v.url !== path) differences.push(`Event ${v.id}: expected ${rule.path}, observed ${v.summary}.`);
    if (!v.unknown && v.heading !== rule.heading) {
      differences.push(`Event ${v.id}: expected “${rule.heading}”, observed “${v.heading}”.`);
    }
  }
  return { events: found.map(v => v.id), notes: [...notes, ...differences], differences };
}

export function liveReview(draft, journey, profile, start, title, links = {}) {
  const { visits, gaps } = journey;
  const lines = criteria(draft);
  const checks = [];
  for (const [i, line] of lines.entries()) {
    const rule = parse(line);
    if (!rule || !includes(profile.names, rule.name) || !includes(profile.headings, rule.heading)) continue;
    const path = rule.path && new URL(rule.path.slice(1), start).href;
    if (path && !profile.urls.includes(path)) continue;
    const number = i + 1;
    const evidence = compare(rule, visits, path);
    const linked = links[number];
    checks.push({ number, text: line, manual: true, expected: [], ...evidence, linked });
  }
  const remaining = lines.length - checks.length;
  const markdown = [
    `# PBI ${draft.id} — ${title} · manual review`, "", `Start: ${start}`,
    "Use authorized test data. Enter any required values manually.", "", "## Observed journey",
    ...visits.map(({ id, tab, action, heading, summary }) =>
      `- Event ${id}, tab ${tab}: ${action.type === "click" ? `click ${action.value || `${action.role} (label withheld)`} [${action.id}]` : action.type} → ${heading} ${summary}`),
    "", "## Required checks (not test results)",
    ...checks.map(c => `- ${c.text} [events: ${c.events.join(", ") || "none"}]${c.linked ? ` [reviewer reference: ${c.linked}]` : ""} ${c.notes.join(" ")}`),
    ...(remaining ? [`- Review ${remaining} other line(s) in the original PBI.`] : []),
    ...(gaps.length ? ["", "## Recording limitations", ...gaps.map(g => `- ${g}`)] : []), "",
  ].join("\n");
  return { target: journey.target, visits, gaps, checks, remaining, groups: [], suggested: [], prompt: "",
    preview: { markdown, cases: [], code: "", gaps: visits.some(v => !v.incomplete) ? 0 : 1 } };
}
