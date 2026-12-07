import path from "node:path";

export function runStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  const suffix = Math.random().toString(16).slice(2, 6);
  return `${day}-${time}-${suffix}`;
}

function assertionLabel(line) {
  const names = [...line.matchAll(/\.([A-Za-z]+)\s*\(/g)].map((match) => match[1]);
  return names.filter((name) => name !== "locator").pop() || "expect";
}

export function instrumentSpec(source, directory) {
  let count = 0;
  const lines = String(source).split("\n").flatMap((line) => {
    if (!/^\s*await expect\(/.test(line)) return [line];
    count += 1;
    const file = `${String(count).padStart(2, "0")}-${assertionLabel(line)}.png`;
    const target = JSON.stringify(path.join(directory, file));
    const indent = line.match(/^\s*/)[0];
    const inner = `${indent}  `;
    return [
      `${indent}try {`,
      `${inner}${line.trim()}`,
      `${inner}await page.screenshot({ path: ${target}, fullPage: true });`,
      `${indent}} catch (error) {`,
      `${inner}await page.screenshot({ path: ${target}, fullPage: true }).catch(() => {});`,
      `${inner}throw error;`,
      `${indent}}`,
    ];
  });
  return lines.join("\n");
}
