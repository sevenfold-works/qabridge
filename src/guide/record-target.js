import { origin } from "./portal.js";

// A PBI can select a reviewed target, never supply a network destination.
export const bankRoot = "https://parabank.parasoft.com/parabank/";
export const bankStart = `${bankRoot}index.htm`;

export function recordingTarget(text) {
  const addresses = String(text).match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  const targets = new Set(addresses.map(address => {
    const value = address.replace(/[.,;)]+$/, "");
    if ([bankRoot, bankStart, bankRoot.slice(0, -1)].includes(value)) return "parabank";
    if ([origin, `${origin}/`].includes(value)) return "practice";
    return null;
  }));
  return targets.size === 1 ? [...targets][0] : null;
}
