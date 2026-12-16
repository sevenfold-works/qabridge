// Shared by the local guide and its file reader. IDs describe identity, never position.
const id = () => crypto.randomUUID();
const unique = values => [...new Set(values)];
const signOut = /^(?:(?:select(?:ing)?|click(?:ing)?(?: on)?) )?(?:sign[- ]?out|log[- ]?out)\b/i;
const numbered = /^(?:\d+[.)]|[-*•])\s+/;
const alternate = /^(?:if|when|given|as (?:a|an)|scenario|otherwise)\b/i;

export function checkLines(text, acceptance) {
  const source = acceptance || text.split(/^\s*(?:#+\s*)?acceptance criteria\b\s*:?\s*/im).at(-1) || text;
  const lines = source.split(/\r?\n|(?<!\d\.)(?<=[.!?])\s+(?=[A-Z])/)
    .map(line => line.trim()).filter(Boolean);
  // A numbered list's introduction is context, not a separate check.
  const checks = lines.filter((line, i) => !(line.endsWith(":") && numbered.test(lines[i + 1])));
  return checks.length ? checks : [text.trim()];
}

function branchName(line) {
  const link = line.match(/^(?:selecting|clicking|opening) the \w+ link,\s*(.{1,120}?),?\s+opens\b/i);
  if (link) return link[1];
  if (numbered.test(line) || alternate.test(line)) {
    return line.replace(numbered, "").split(/\s+[–—-]\s+|[:,]/)[0].trim() || line;
  }
  return "";
}

export function suggestSplit(text) {
  return (text.match(/^\s*(?:\d+[.)]|[-*•])\s+|\b(?:selecting|clicking|opening) the \w+ link,|^(?:if|when|given|as an?) /gim) ?? []).length >= 2;
}

export function newGroup(name, screens, setup = "") {
  return { id: id(), name: name.trim().slice(0, 100), checks: [], screens: [...screens], setup };
}

export function createOrganization(lines, screens) {
  const screenIds = screens.map(id);
  const checks = lines.map(text => ({ id: id(), text }));
  const groups = [];
  const names = screens.map(name => name.trim().toLowerCase());
  const login = names.findIndex(name => /^(?:sign[- ]?in|log[- ]?in)$/.test(name));
  const logout = names.findIndex(name => signOut.test(name));
  const destinations = lines.map(line => names.indexOf(branchName(line).toLowerCase()));
  const first = destinations.find(n => n >= 0 && n !== logout && n > login);
  const start = login >= 0 ? "Start signed out." : "Start at the first screen.";
  let current;
  const branches = [];
  for (const [i, check] of checks.entries()) {
    const line = check.text.replace(numbered, "");
    const branch = i === 0 && login >= 0 && /^if\b/i.test(line) && !lines.slice(1).some(s => alternate.test(s))
      ? "" : branchName(check.text);
    const end = signOut.test(line);
    // "Return after each visit" is one requirement shared by all the visits.
    if (branches.length && /^(?:return|go back|use .*back).*\beach\b/i.test(line)) {
      for (const group of branches) group.checks.push(check.id);
      continue;
    }
    if (!current || ((branch || end) && groups.length < 100)) {
      const target = destinations[i];
      let name = login >= 0 ? "Sign in" : "Getting started";
      let route = screenIds.slice(0, first ?? (logout >= 0 ? logout : screens.length));
      let setup = start;
      if (end) {
        name = "Sign out";
        setup = "Sign in with a fresh session before signing out.";
        if (logout >= 0) route.push(screenIds[logout]);
      } else if (branch) {
        name = branch;
        if (target >= 0) route = unique([...route, screenIds[target]]);
        if (first > 0 && target >= first) {
          setup = `${login >= 0 ? "Sign in separately. " : ""}Open ${screens[first - 1]} and choose ${screens[target]}.`;
        } else if (login >= 0 && first !== 0) {
          setup = "Sign in separately before this check.";
        }
      }
      current = newGroup(name, route.length ? route : screenIds, setup);
      groups.push(current);
      if (branch && !end) branches.push(current);
    }
    current.checks.push(check.id);
  }
  if (groups.length === 1) {
    groups[0].name = "Full journey";
    groups[0].screens = [...screenIds];
  }
  return {
    mode: "many", editing: true, needsReview: false, screenIds, checks, groups, selected: groups[0].id,
  };
}

// Only reconcile on entering the editor, never on each keystroke in the PBI.
export function refreshChecks(plan, lines) {
  const previous = new Map();
  for (const check of plan.checks) {
    if (!previous.has(check.text)) previous.set(check.text, []);
    previous.get(check.text).push(check);
  }
  plan.checks = lines.map(text => previous.get(text)?.shift() ?? { id: id(), text });
  const keep = new Set(plan.checks.map(check => check.id));
  for (const group of plan.groups) group.checks = group.checks.filter(key => keep.has(key));
}

export function changeScreen(plan, index, next) {
  if (!plan) return;
  plan.needsReview = true;
  if (index == null) {
    plan.screenIds.push(id());
    return;
  }
  const [key] = plan.screenIds.splice(index, 1);
  if (next != null) plan.screenIds.splice(next, 0, key);
  else for (const group of plan.groups) group.screens = group.screens.filter(item => item !== key);
}

export function splitGroup(plan, group, name, checks) {
  const moved = group.checks.filter(key => checks.includes(key));
  if (!moved.length || moved.length === group.checks.length) return false;
  const next = newGroup(name, group.screens, group.setup);
  next.checks = moved;
  group.checks = group.checks.filter(key => !moved.includes(key));
  plan.groups.splice(plan.groups.indexOf(group) + 1, 0, next);
  plan.selected = next.id;
  return true;
}

export function mergeGroups(plan, group, other, name) {
  group.checks = unique([...group.checks, ...other.checks]);
  group.screens = unique([...group.screens, ...other.screens]);
  group.name = name;
  plan.groups.splice(plan.groups.indexOf(other), 1);
  plan.selected = group.id;
}

export function coverage(plan) {
  if (plan.mode === "one") return [];
  const assigned = new Set(plan.groups.flatMap(group => group.checks));
  const missing = plan.checks.flatMap((check, i) => assigned.has(check.id) ? [] : [i + 1]);
  const issues = [];
  if (missing.length) issues.push(`Unassigned checks: ${missing.join(", ")}`);
  for (const [i, group] of plan.groups.entries()) {
    const gaps = [];
    if (!group.checks.length) gaps.push("checks");
    if (!group.screens.length) gaps.push("screens");
    if (!group.setup.trim()) gaps.push("a starting point");
    if (gaps.length) issues.push(`Scenario ${i + 1} needs ${gaps.join(" and ")}`);
  }
  return issues;
}

export function validOrganization(plan, screens, reviewed) {
  if (plan === undefined) return true; // Existing screen-only checklists.
  const ids = list => Array.isArray(list) && list.every(key => typeof key === "string" && key.length > 0 && key.length <= 64)
    && unique(list).length === list.length;
  const label = (value, max) => typeof value === "string" && value.trim() && value.length <= max;
  if (!plan || !["one", "many"].includes(plan.mode) || typeof plan.editing !== "boolean" ||
      typeof plan.needsReview !== "boolean" || !ids(plan.screenIds) || plan.screenIds.length !== screens.length ||
      !Array.isArray(plan.checks) || !plan.checks.length || !ids(plan.checks.map(c => c?.id)) ||
      !plan.checks.every(c => label(c.text, 100000)) || !Array.isArray(plan.groups) || !plan.groups.length ||
      plan.groups.length > 100 || !ids(plan.groups.map(g => g?.id)) || !plan.groups.some(g => g.id === plan.selected)) return false;
  const checks = new Set(plan.checks.map(c => c.id));
  if (!plan.groups.every(g => label(g.name, 100) && typeof g.setup === "string" && g.setup.length <= 1000 &&
    ids(g.checks) && g.checks.every(key => checks.has(key)) && ids(g.screens) &&
    g.screens.every(key => plan.screenIds.includes(key)))) return false;
  return !reviewed || (!plan.editing && (plan.mode === "one" || (!plan.needsReview && !coverage(plan).length)));
}
