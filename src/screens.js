export class ScreenError extends Error {
  constructor() {
    super("Check screens.json. It must be UTF-8 JSON with a screens list, a URL and a controls list for each screen.");
  }
}

export function parseScreens(text) {
  let data;
  try {
    data = JSON.parse(text.trim());
  } catch {
    throw new ScreenError();
  }
  if (!Array.isArray(data?.screens) || !data.screens.every((page) =>
    typeof page?.url === "string" && Array.isArray(page.controls) &&
    page.controls.every((item) => typeof item?.role === "string" && typeof item.name === "string")
  )) throw new ScreenError();
  return data;
}

export function screenList(description, acceptance) {
  const text = `${description || ""}\n${acceptance || ""}`;
  const found = [];
  const add = (raw) => {
    const value = String(raw).replace(/[),.;:]+$/g, "").trim();
    if (!value) return;
    const key = value.toLowerCase();
    if (found.some((item) => item.toLowerCase() === key)) return;
    found.push(value);
  };
  for (const match of text.matchAll(/https?:\/\/[^\s)]+/g)) add(match[0]);
  for (const match of text.matchAll(/\/[A-Za-z0-9][A-Za-z0-9./_-]*\.html?/g)) add(match[0]);
  for (const match of text.matchAll(/\b((?:[A-Za-z]+ ){1,3}page)\b/g)) {
    add(match[1].replace(/^(the|a)\s+/i, ""));
  }
  return found;
}

export function rememberPage(pages, page) {
  if (!page?.url || !String(page.url).startsWith("http")) return pages;
  const controls = [];
  const seen = new Set();
  for (const control of page.controls || []) {
    const role = String(control.role || "").trim();
    const name = String(control.name || "").replace(/\s+/g, " ").trim();
    const testId = String(control.testId || "").trim();
    const testAttr = String(control.testAttr || "").trim();
    if (!role || !name) continue;
    const key = `${role}\n${name.toLowerCase()}\n${testId.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const saved = { role, name };
    if (testId) saved.testId = testId;
    if (testId && testAttr) saved.testAttr = testAttr;
    if (control.href) saved.href = String(control.href).trim();
    if (control.hidden) saved.hidden = true;
    controls.push(saved);
  }
  return [...pages.filter((item) => item.url !== page.url), { url: page.url, controls }];
}

export function catalogText(pages) {
  if (!pages?.length) return "";
  return pages
    .map((page) => {
      const lines = [`### ${page.url}`];
      if (!page.controls?.length) lines.push("- No controls collected.");
      else {
        for (const control of page.controls) {
          const id = control.testId ? ` [${control.testId}]` : "";
          lines.push(`- ${control.role}: ${control.name}${id}`);
        }
      }
      return lines.join("\n");
    })
    .join("\n\n");
}
