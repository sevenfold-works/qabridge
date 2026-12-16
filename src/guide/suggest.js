// Suggestions are labels for a human checklist, never destinations to visit.
const address = /\b(?:https?:\/\/[^\s<>"']+|(?:[\w-]+\.)+(?:com|org|net|gov|edu|test|dev|io|app)(?:\/[^\s<>"']*)?)|\/[\w./-]+\.html?\b/gi;
const navigation = /^(?:(?:then|and|first|next|please|(?:the )?user|i)\s+)*(?:open(?:s|ing)?|visit(?:s|ing)?|go(?:es)? to|navigates? to|click(?:s|ing)?(?: on)?|select(?:s|ing)?|choose|start (?:at|on)|return to)\s+(.+)/i;
const separator = /\r?\n|(?<!\d)\.\s+|[!?;]\s+|(?:,\s+|\s+and )(?:then )?(?=open |visit |go to |select |click |sign |navigate )/i;

function destination(target) {
  const label = target.split(/\s+(?:opens?|shows?|displays?|returns?|with|and|to verify|to check|for|from|under|after|in the|on the)\b|,|[–—]/i)[0]
    .replace(/^the\s+/i, "").replace(/\s+(?:link|menu|button|option|tab)$/i, "").trim();
  if (/^(?:(?:browser['’]s )?back|next|save|cancel|submit|close|continue|(?:first|second|third|last)\b.*|\d+)$/i.test(label)
      || /^continue to\b/i.test(label) || label.match(address)) return "";
  return label;
}

export function suggestScreens(text) {
  const screens = new Map();
  let afterSignIn;
  function add(value) {
    const name = value.trim().replace(/^[“"']|[”"'.:,;]+$/g, "").trim();
    if (!name || name.length > 120 || screens.size >= 100) return;
    const key = name.toLowerCase().replace(/\s+(page|screen)$/, "").replace(/\/$/, "")
      .replace(/^(?:sign[- ]?in|log[- ]?in)$/, "sign in").replace(/^(?:sign|log)[- ]?out$/, "sign out");
    if (!screens.has(key)) screens.set(key, name);
  }

  for (const raw of text.split(separator)) {
    const numbered = /^\s*(?:\d+[.)]|[-*•])\s+/.test(raw);
    const line = raw.trim().replace(/^(?:\d+[.)]|[-*•]|given|when|then|and)\s+/i, "");
    if (!line) continue;
    const urls = line.match(address) || [];
    const target = destination(line.match(navigation)?.[1] ?? "");
    const ordinal = line.match(/^(?:selecting|clicking|opening) the \w+ link,\s*(.{1,120}?),?\s+opens\b/i);
    const page = line.match(/^(?:the |on the |on )?([\w][\w '&-]{0,40}?\s+(?:page|screen|dashboard|homepage))\b/i);
    const listed = numbered && line.match(/^(.{1,70}?)\s*(?:[–—:]|\s-\s)/);
    if (ordinal) {
      add(ordinal[1]);
    } else if (target) {
      add(target);
    } else if (listed && !urls.length && !navigation.test(line)) {
      add(listed[1]);
    } else if (page && !navigation.test(line) && !urls.length && page[1].split(/\s+/).length <= 5) {
      add(page[1]);
    }
    if (!ordinal && !target) {
      for (const url of urls) {
        const label = url.split(/[?#]/)[0];
        if (!label.includes("@")) add(label);
      }
    }
    if (/^(?:sign[- ]?in|log[- ]?in)\b|\b(?:sign-in|login) (?:page|screen|prompt)\b|^after sign[- ]in\b|\bsigns in\b/i.test(line)) add("Sign in");
    const signedIn = line.match(/^after sign[- ]in,\s+(?:the )?([\w '&-]{1,50} (?:navigation bar|dashboard|home page|homepage))\b/i);
    if (signedIn) afterSignIn = signedIn[1];
    if (/^(?:sign out|log out|logout)\b/i.test(line)) add("Sign out");
  }
  // A summary often mentions signing out before the individual steps.
  if (screens.has("sign out")) {
    const end = screens.get("sign out");
    screens.delete("sign out");
    screens.set("sign out", end);
  }
  const result = [...screens.values()];
  // Acceptance criteria may describe the signed-in screen after the summary lists the whole trip.
  if (afterSignIn && screens.has("sign in") && !screens.has(afterSignIn.toLowerCase()) && screens.size < 100) {
    result.splice(result.indexOf(screens.get("sign in")) + 1, 0, afterSignIn);
  }
  return result;
}
