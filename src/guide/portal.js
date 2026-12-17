// The practice portal has one synthetic role. Its addresses are fulfilled locally by Playwright.
export const origin = "https://portal.example.test";
export const example = `Open the Staff portal at https://portal.example.test.
Sign in and open Applications.
Visit the first three applications:
1. Reservations — check the heading “New reservation request”.
2. Training — check the account details.
3. Reports — check all four menu options: “Attendance”, “Enrollment”, “Corrections” and “Administration”.
Return to Applications after each visit.
Sign out and check the heading “Signed out”.`;
const targets = [
  ["Staff portal", "/", "Staff portal"],
  ["Sign in", "/sign-in", "Sign in"],
  ["Applications", "/applications", "Applications"],
  ["Reservations", "/reservations", "New reservation request"],
  ["Training", "/training", "Training"],
  ["Account details", "/training", "Account details"],
  ["Reports", "/reports", "Reports"],
  ["Sign out", "/sign-out", "Signed out"],
].map(([name, path, heading]) => ({ name, url: origin + path, heading }));

export function isPractice(text) {
  return String(text || "").includes(origin);
}

export function shortUrl(url) {
  try {
    const value = new URL(url);
    return `${value.origin}${value.pathname}`;
  } catch {
    return String(url || "");
  }
}

// Ignore volatile SSO query tokens when comparing confirmed pages.
export function sameScreen(a, b) {
  if (!a || !b) return false;
  if (String(a.heading || "") !== String(b.heading || "")) return false;
  try {
    const left = new URL(a.url);
    const right = new URL(b.url);
    return left.origin === right.origin && left.pathname === right.pathname;
  } catch {
    return a.url === b.url;
  }
}

export function practiceTarget(label) {
  const key = label.trim().toLowerCase().replace(/\/$/, "");
  return targets.find(t => t.name.toLowerCase() === key || t.url.replace(/\/$/, "") === key);
}

export function matches(target, page) {
  return Boolean(target && page && target.url === page.url && target.heading === page.heading);
}

function validControls(entry) {
  return entry && typeof entry.url === "string" && typeof entry.heading === "string" &&
    Array.isArray(entry.controls) &&
    entry.controls.every(control => typeof control?.name === "string" && typeof control?.role === "string") &&
    entry.controls.some(control => control.role === "heading" && control.name === entry.heading);
}

export function validPractice(items, screens) {
  if (items === undefined) return true;
  return Array.isArray(items) && items.length === screens.length && items.every((entry, i) => {
    if (entry === null || entry === "skipped") return true;
    if (!validControls(entry)) return false;
    const target = practiceTarget(screens[i]);
    // Only enforce the sample portal map for pages on that portal.
    // Real PBIs often reuse labels like "Sign in" or "Applications".
    if (target && String(entry.url || "").startsWith(origin)) return matches(target, entry);
    return true;
  });
}
