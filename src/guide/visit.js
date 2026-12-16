import { practiceTarget, matches, isPractice, shortUrl, sameScreen } from "./portal.js";

const el = key => document.getElementById(key);
const write = (key, value) => { el(key).textContent = value; };

export function beginVisit(draft, request, changed, leave) {
  const practice = isPractice(draft.text);
  const { screens, organization } = draft;
  const items = draft.practice ??= screens.map(() => null);
  const groups = organization?.mode === "many" ? organization.groups : [];
  const filter = el("filter");
  const address = el("address");
  const channel = practice ? "practice" : "site";
  const confirmed = i => Boolean(items[i]?.controls);
  const target = i => practice ? practiceTarget(screens[i]) : { name: screens[i], heading: null, url: null };
  const indices = screens.map((_, i) => i);
  let visible = indices;
  let selected = indices.find(i => !confirmed(i)) ?? 0;
  let current = null;
  let rejected = false;
  let busy = false;
  let stopped = false;
  let timer;

  write("visit-mode", practice
    ? "Local practice · One browser window for the whole checklist"
    : "Live site · One browser window for the whole checklist");
  write("portal-label", practice ? "Staff portal" : "Application");
  write("portal-note", practice
    ? "Mirror of the practice window beside this guide"
    : "Mirror of the site window beside this guide");
  el("address").placeholder = practice ? "/applications" : "https://…";
  el("address").setAttribute("aria-label", practice ? "Practice address" : "Page address");

  function report(message = "") {
    write("visit-error", message);
    el("visit-error").hidden = !message;
  }

  function duplicateOf() {
    if (!current || practice) return null;
    for (let i = 0; i < items.length; i++) {
      if (i === selected || !items[i]?.controls) continue;
      if (sameScreen(items[i], current)) return screens[i];
    }
    return null;
  }

  function canConfirm() {
    if (!current || rejected || address.value !== current.url) return false;
    if (practice) return matches(target(selected), current);
    return Boolean(current.heading) && !duplicateOf();
  }

  function drawChecklist() {
    const total = indices.filter(confirmed).length;
    const skipped = items.filter(v => v === "skipped").length;
    write("visit-progress", `${total} of ${screens.length} confirmed${skipped ? ` · ${skipped} skipped` : ""}`);
    el("meter").max = screens.length;
    el("meter").value = total;
    el("targets").replaceChildren();
    for (const i of visible) {
      const row = document.createElement("button");
      const marker = document.createElement("span");
      marker.className = "ordinal";
      marker.textContent = confirmed(i) ? "✓" : i + 1;
      const state = items[i] === "skipped" ? " · Skipped" : "";
      row.append(marker, target(i)?.name ?? screens[i], state);
      row.setAttribute("aria-pressed", i === selected);
      row.setAttribute("aria-label", `${i + 1}. ${screens[i]}${confirmed(i) ? " · Confirmed" : state}`);
      row.onclick = () => select(i);
      el("targets").append(row);
    }
    const expected = target(selected);
    write("expected", expected?.name ?? screens[selected]);
    const owners = groups.filter(g => g.screens.includes(organization.screenIds[selected])).length;
    write("visit-hint", practice
      ? (expected
        ? `Look for “${expected.heading}”. ${owners > 1 ? `Shared by ${owners} scenarios.` : "Keep the practice window open — click through there, confirm here."}`
        : "This screen isn’t in the practice portal. Skip it or edit the checklist.")
      : `Keep the site window open. Navigate there to “${screens[selected]}” (or type its URL above), then confirm here. Do not close the browser between screens.`);
    const saved = items[selected];
    write("capture", total === screens.length ? "All screens confirmed. No test has run."
      : confirmed(selected) ? `Saved: ${saved.heading} · ${saved.controls.length} controls`
      : saved === "skipped" ? "Skipped for now. This screen still needs review." : "Is this the right screen?");
    el("undo").hidden = !confirmed(selected);
    el("skip").hidden = confirmed(selected);
    el("visit-review").hidden = total !== screens.length;
    el("confirm").classList.toggle("primary", total !== screens.length);
    write("confirm", confirmed(selected) ? "Reconfirm screen" : "Confirm screen");
    drawMatch();
  }

  function drawMatch() {
    const expected = target(selected);
    const editingAddress = current && address.value !== current.url;
    const match = canConfirm();
    el("match").classList.toggle("notice", match);
    const used = duplicateOf();
    write("finding", !current ? "No browser window connected" : editingAddress ? "Address not opened"
      : rejected ? "Choose another screen"
      : used ? "Already confirmed for another screen"
      : match ? "✓ Ready to confirm" : practice ? "Not a match yet" : "Get this screen into the open window");
    write("evidence", !current ? "Use Reopen browser window. Confirm keeps one window for every checklist item."
      : editingAddress ? "Choose Go to open this address, or refresh to restore the current page."
      : rejected ? "In the same site window, go to the right page, then check again."
      : used ? `This page is already saved as “${used}”. Stay in the same window and navigate to the real “${screens[selected]}” page.`
      : match ? (practice
        ? `Found “${current.heading}” on the practice portal.`
        : `Found “${current.heading}” at ${shortUrl(current.url)}. Sign-in pages often use a long address — that is normal.`)
      : practice
        ? (expected ? `Expected ${expected.url} with the heading “${expected.heading}”.` : "This page can’t confirm the selected screen.")
        : "Use the site window beside this guide (or Go / links above). Stay in that same window for the next screens too.");
    el("confirm").disabled = busy || !match;
    el("reject").disabled = busy || !current;
    write("show-window", current ? "Bring site window forward ↗" : "Reopen browser window");
  }

  function select(i) {
    selected = i;
    rejected = false;
    report();
    drawChecklist();
    el("targets").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  }

  function saveItem(entry) {
    items[selected] = entry;
    changed();
    const start = visible.indexOf(selected) + 1;
    const order = [...visible.slice(start), ...visible.slice(0, start)];
    const next = order.find(i => items[i] === null) ?? order.find(i => items[i] === "skipped");
    select(entry && next !== undefined ? next : selected);
  }

  function showPage(snapshot) {
    if (JSON.stringify(snapshot) === JSON.stringify(current)) return;
    current = snapshot;
    rejected = false;
    if (document.activeElement !== address) address.value = current?.url ?? "";
    write("observed", current?.heading || (current ? current.url : "Browser window closed"));
    write("page-summary", current?.summary ?? "");
    el("links").replaceChildren();
    for (const label of current?.actions ?? []) {
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => command("choose", label);
      el("links").append(button);
    }
    drawMatch();
  }

  let generation = 0;
  async function poll() {
    const token = generation;
    try {
      const snapshot = await request(channel, { action: "observe" });
      if (!stopped && token === generation) showPage(snapshot);
    } catch {
      if (!stopped && token === generation) showPage(null);
    }
    if (!stopped && token === generation) timer = setTimeout(poll, current ? 450 : 1200);
  }

  async function command(action, value) {
    if (busy || stopped) return;
    clearTimeout(timer);
    generation++;
    busy = true;
    el("visit").inert = true;
    report();
    try {
      const result = await request(channel, {
        action, value, expected: current, label: screens[selected],
      });
      if (action === "confirm") saveItem(result);
      else {
        showPage(result);
        if (action !== "show") {
          address.value = current?.url ?? "";
          rejected = false;
        }
      }
    } catch (error) {
      report(error.message);
      // Keep the live mirror on a failed confirm so the tester can retry immediately.
      if (action !== "go" && action !== "confirm" && action !== "show") showPage(null);
    } finally {
      busy = false;
      el("visit").inert = false;
      drawMatch();
      if (current || action !== "open") timer = setTimeout(poll, 350);
    }
  }

  filter.replaceChildren(new Option("All scenarios", ""));
  filter.hidden = !groups.length;
  for (const group of groups) filter.add(new Option(group.name, group.id));
  filter.onchange = () => {
    const group = groups.find(g => g.id === filter.value);
    visible = group ? indices.filter(i => group.screens.includes(organization.screenIds[i])) : indices;
    select(visible.find(i => !confirmed(i)) ?? visible[0]);
  };
  el("location").onsubmit = event => {
    event.preventDefault();
    command("go", address.value.trim());
  };
  address.oninput = drawMatch;
  el("previous").onclick = () => command("back");
  el("next").onclick = () => command("forward");
  el("reload").onclick = () => command("refresh");
  el("show-window").onclick = () => command(current ? "show" : "open");
  el("confirm").onclick = () => {
    const used = duplicateOf();
    if (used) {
      report(`This page is already saved as “${used}”. Open the real “${screens[selected]}” page first.`);
      return;
    }
    command("confirm", screens[selected]);
  };
  el("reject").onclick = () => {
    rejected = true;
    drawMatch();
    address.select();
  };
  el("skip").onclick = () => saveItem("skipped");
  el("undo").onclick = () => saveItem(null);
  async function close(review) {
    stopped = true;
    clearTimeout(timer);
    el("visit").inert = true;
    try {
      await request(channel, { action: "close" });
    } finally {
      el("visit").inert = false;
      leave(review);
    }
  }
  el("leave-visit").onclick = () => close(false);
  el("visit-review").onclick = () => close(true);
  drawChecklist();
  command("open");
}
