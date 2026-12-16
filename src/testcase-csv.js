const HEADER = ["ID", "Work Item Type", "Title", "Test Step", "Step Action", "Step Expected"];

function cell(value) {
  const text = String(value ?? "");
  // A leading =, +, - or @ makes Excel treat the cell as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function words(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9?]+/g, " ").trim();
}

// "Click the Register link." -> "register link", matched inside "Clicking the Register link opens ..."
function stepFor(item, steps) {
  if (Number.isInteger(item.step) && item.step >= 1 && item.step <= steps.length) return item.step;
  const text = words(item.text);
  for (let index = 0; index < steps.length; index += 1) {
    const target = words(steps[index]).replace(/^(?:click|select|open|press|choose|enter a value in|enter|fill)\s+(?:on\s+)?(?:the\s+)?/, "");
    if (target.split(" ").length >= 2 && text.includes(target)) return index + 1;
  }
  return steps.length;
}

export function testCaseCsv({ title, preconditions = "", steps = [], expected = [] }) {
  const actions = [...steps];
  const offset = preconditions ? 1 : 0;
  if (preconditions) actions.unshift(`Precondition: ${preconditions}`);
  if (!actions.length) actions.push("Open the application.");
  const results = actions.map(() => []);
  for (const item of expected) {
    const step = steps.length ? stepFor(item, steps) + offset : actions.length;
    results[step - 1].push(item.text);
  }
  const rows = [HEADER];
  actions.forEach((action, index) => {
    rows.push([
      "",
      index === 0 ? "Test Case" : "",
      index === 0 ? title : "",
      String(index + 1),
      action,
      results[index].join("\n"),
    ]);
  });
  return `\uFEFF${rows.map(row => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
