const SCREEN_ASSERT = /toHaveText\s*\(|toContainText\s*\(|toHaveValue\s*\(|toHaveTitle\s*\(/;

function fillPlaceholder(line) {
  return line.replace(/\.fill\(\s*(['"])[\s\S]*?\1\s*\)/g, ".fill('***')");
}

export function scrubScript(script, secrets = []) {
  const usable = secrets.filter((secret) => typeof secret === "string" && secret.length >= 4);
  const lines = String(script).split(/\r?\n/).flatMap((line) => {
    if (SCREEN_ASSERT.test(line)) return [];
    let next = line;
    if (/\.fill\s*\(/.test(next) && /password|secret|token|passwd/i.test(next)) {
      next = fillPlaceholder(next);
    }
    for (const secret of usable) {
      if (next.includes(secret)) next = next.split(secret).join("***");
    }
    return [next];
  });
  return lines.join("\n");
}

export function mediaNames(names) {
  return names.filter((name) => /\.(zip|webm|mp4|har|png|jpg|jpeg)$/i.test(name) || /trace/i.test(name));
}

export function omitMediaNames(text, names) {
  let next = text;
  for (const name of mediaNames(names)) {
    next = next.split(name).join("");
  }
  return next;
}
