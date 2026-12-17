// Marks for the run popup. A step number is enough; the step sentence stays in the guide.
export function stepMarks(texts, passed, { done = false, outcome = null, live = false } = {}) {
  const limit = texts.length;
  const have = new Set(passed.filter((n) => Number.isInteger(n) && n > 0 && n <= limit));
  const last = [...have].reduce((max, n) => Math.max(max, n), 0);
  let failed = null;
  if (done && outcome === "failed" && have.size > 0) {
    const missing = texts.findIndex((_, index) => !have.has(index + 1));
    if (missing >= 0) failed = missing + 1;
  }
  return texts.map((text, index) => {
    const n = index + 1;
    let state = "wait";
    if (have.has(n)) state = "pass";
    else if (failed === n) state = "fail";
    else if (live && !done && last + 1 === n) state = "now";
    else if (done && outcome === "passed") state = "pass";
    return { n, text, state };
  });
}
