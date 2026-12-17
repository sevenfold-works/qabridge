import { bankRoot, bankStart } from "./record-target.js";
import { extraLabels, liveJourney, liveReview } from "./live-review.js";

// Public demo only. The browser sends indexes into these lists, not page text.
// Never add customer names, account numbers, field values or login details.
export const bankProfile = {
  live: true,
  main: "#rightPanel,main",
  fallback: "#leftPanel h2",
  urls: [bankRoot, ...[
    "index", "about", "services", "contact", "lookup", "register", "overview", "login", "logout",
    "openaccount", "billpay", "findtrans", "updateprofile", "activity", "transfer", "requestloan",
  ].map(name => `${bankRoot}${name}.htm`)],
  headings: [
    "Heading not recorded", "Customer Login", "About Us", "ParaSoft Demo Website", "Services",
    "Customer Care", "Customer Lookup", "Signing up is easy!", "Accounts Overview", "Account Details",
    "Open New Account", "Account Opened!", "Bill Payment Service", "Bill Payment Complete",
    "Find Transactions", "Transaction Results", "Update Profile", "Profile Updated",
    "Transfer Funds", "Apply for a Loan", "Error!",
  ],
  names: [
    "Log In", "About Us", "Services", "Contact Us", "Register", "Forgot login info?",
    "Open New Account", "Accounts Overview", "Transfer Funds", "Bill Pay", "Send Payment",
    "Find Transactions", "FIND TRANSACTIONS", "Update Contact Info", "Update Profile",
    "Request Loan", "Log Out",
  ],
  summaries: [""], optionLabels: [], fields: [],
};

export function bankRequestAllowed(address) {
  try {
    const url = new URL(address);
    return !url.username && !url.password && url.href.startsWith(bankRoot) &&
      !/%(?:2f|5c|2e|25)/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function bankLabels(draft) {
  return extraLabels(draft, bankProfile);
}

export function captureProfile(draft, useLabels) {
  if (!useLabels) return bankProfile;
  const { names, headings } = bankLabels(draft);
  return { ...bankProfile, names: [...bankProfile.names, ...names], headings: [...bankProfile.headings, ...headings] };
}

export function bankJourney(events, useLabels = false) {
  return liveJourney(events, "parabank", useLabels);
}

export function bankReview(draft, journey, links) {
  if (!journey.format) return legacyReview(draft, journey);
  return liveReview(draft, journey, captureProfile(draft, journey.useLabels), bankStart, "ParaBank", links);
}

// Preserve the exact markdown used to verify previously saved manual cases.
function requirement(line, number, visits) {
  const check = { number, text: line, manual: true, events: [], expected: [], notes: [] };
  const match = line.match(/^(?:Level \d+\.\s*)?Clicking the (.+?) (link|button) (?:(?:opens|returns to) (\/[\w-]+\.htm) and )?shows the heading (.+?)\.?$/i);
  if (!match) return null;
  const [, name, role, path, heading] = match;
  if (!bankProfile.names.includes(name) || !bankProfile.headings.includes(heading) ||
      (path && !bankProfile.urls.includes(bankRoot + path.slice(1)))) return null;
  const found = visits.filter(v => v.action.type === "click" && v.action.role === role.toLowerCase() &&
    v.action.value.toLowerCase() === name.toLowerCase());
  if (!found.length) check.notes.push("No matching recorded action.");
  for (const visit of found) {
    check.events.push(visit.id);
    if (path && visit.url !== bankRoot + path.slice(1)) check.notes.push(`Event ${visit.id}: expected ${path}, observed ${visit.summary}.`);
    if (visit.heading !== heading) check.notes.push(`Event ${visit.id}: expected “${heading}”, observed “${visit.heading}”.`);
  }
  return check;
}

function legacyReview(draft, journey) {
  const { visits, gaps } = journey;
  // The supplied example's description includes login and personal test data.
  // Never carry descriptions, unstructured notes or free-form criteria into a saved case.
  const source = draft.acceptance ?? draft.text.split(/^\s*acceptance criteria\s*:?\s*$/im)[1] ?? draft.text;
  const lines = source.split(/\r?\n|(?=\bLevel \d+\. )/).map(s => s.trim()).filter(Boolean);
  const safeChecks = lines.map((line, i) => requirement(line, i + 1, visits)).filter(Boolean);
  const markdown = [
    `# PBI ${draft.id} — ParaBank · manual review`, "", `Start: ${bankStart}`,
    "Use authorized test data. Enter any required values manually.", "", "## Observed visits",
    ...visits.map(({ id, tab, action, heading, summary }) =>
      `- Event ${id}, tab ${tab}: ${action.value ?? action.type} → ${heading} (${summary})`),
    "", "## Required checks (not test results)",
    ...safeChecks.map(c => `- ${c.text} [events: ${c.events.join(", ") || "none"}] ${c.notes.join(" ")}`),
    ...(lines.length > safeChecks.length ? ["- Review the remaining requirements in the original PBI."] : []),
    ...gaps.map(gap => `- ${gap}`), "",
  ].join("\n");
  return { target: "parabank", visits, gaps, checks: safeChecks, groups: [], suggested: [], prompt: "",
    preview: { markdown, cases: [], code: "", gaps: visits.length ? 0 : 1 } };
}
