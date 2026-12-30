import fs from "node:fs";
import path from "node:path";
import { commonDir } from "./paths.js";

export const SUGGESTED = "suggested-pbi.txt";

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const ID = /^[SACT]\d{1,4}$/;

function clip(value, max) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function blockName(raw) {
  const name = String(raw || "").replace(/[^A-Za-z0-9_]/g, "");
  if (/^sign[\s_-]*in$/i.test(name) || /^login$/i.test(name)) return "SignIn";
  if (/^sign[\s_-]*out$/i.test(name) || /^log[\s_-]*out$/i.test(name)) return "SignOut";
  return name && NAME.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : "";
}

function firstUrl(steps, pbiText) {
  const open = steps.find(step => /^Open\s+\S+/i.test(step.text || ""));
  const fromStep = open?.text.match(/^Open\s+(\S+?)\.?$/i)?.[1];
  if (fromStep) return fromStep;
  return String(pbiText || "").match(/https?:\/\/[^\s<>"')]+/)?.[0] || "";
}

function numbered(steps) {
  return steps.map((step, index) => `${index + 1}. ${step.text}`);
}

// Draft a PBI in the writing standard from the recording. The original work item stays separate.
export function suggestedPbiText(steps, pbiText = "") {
  const kept = (steps || []).filter(step => step && step.text && step.keep !== false);
  const url = firstUrl(kept, pbiText);
  const lines = [];
  if (url) lines.push(`Application URL: ${url}`, "");
  lines.push(...numbered(kept));
  return `${lines.join("\n").trim()}\n`;
}

export function listSharedBlocks(folder) {
  const dir = commonDir(folder);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(name => name.endsWith(".json"))
    .map(name => {
      try {
        const saved = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
        return saved?.name ? { name: saved.name, sentences: saved.sentences || [] } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function cleanBlocks(blocks, steps) {
  const ids = new Set((steps || []).map(step => step.id).filter(Boolean));
  const out = [];
  for (const item of Array.isArray(blocks) ? blocks.slice(0, 20) : []) {
    const name = blockName(item?.name);
    const action = /reuse/i.test(item?.action || "") ? "reuse" : /define|reusable/i.test(item?.action || "define") ? "define" : "";
    const from = clip(item?.from, 8);
    const to = clip(item?.to || item?.from, 8);
    if (!name || !action || !ID.test(from) || !ID.test(to)) continue;
    if (ids.size && (!ids.has(from) || !ids.has(to))) continue;
    if (out.some(block => block.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, action, from, to });
  }
  return out;
}

export function blocksForPlan(blocks, plan) {
  const kept = (plan || []).filter(step => step.keep && step.text);
  const ids = kept.map(step => step.id);
  return cleanBlocks(blocks, kept).flatMap(block => {
    const a = ids.indexOf(block.from);
    const b = ids.indexOf(block.to);
    if (a < 0 && b < 0) return [];
    const start = a < 0 ? b : b < 0 ? a : Math.min(a, b);
    const end = a < 0 ? b : b < 0 ? a : Math.max(a, b);
    return [{ ...block, from: kept[start].id, to: kept[end].id }];
  });
}

function expectedAfter(reply, stepId) {
  return (Array.isArray(reply?.expectedResults) ? reply.expectedResults : [])
    .filter(item => item?.after === stepId && item?.source === "pbi" && clip(item.text, 300))
    .map(item => clip(item.text, 300));
}

// Fill stated values and place work-item results on the suggested PBI.
export function markedPbiText(plan, blocks, reply = null) {
  const kept = (plan || []).filter(step => step.keep && step.text);
  const marks = blocksForPlan(blocks, kept);
  const lines = [];
  const url = firstUrl(kept, "");
  if (url) lines.push(`Application URL: ${url}`, "");
  let n = 0;
  for (let i = 0; i < kept.length; i += 1) {
    const start = marks.find(block => block.from === kept[i].id);
    if (start) {
      lines.push(start.action === "reuse" ? `[[QABridge:Reuse ${start.name}]]` : `[[QABridge:Define ${start.name}]]`);
    }
    n += 1;
    lines.push(`${n}. ${kept[i].text}`);
    for (const result of expectedAfter(reply, kept[i].id)) lines.push(result);
    const end = marks.find(block => block.to === kept[i].id);
    if (end) lines.push("[[QABridge:End]]");
  }
  return `${lines.join("\n").trim()}\n`;
}

export function writeSuggestedPbi(folder, text) {
  fs.writeFileSync(path.join(folder, SUGGESTED), text.endsWith("\n") ? text : `${text}\n`);
  return path.join(folder, SUGGESTED);
}

export function readSuggestedPbi(folder) {
  const file = path.join(folder, SUGGESTED);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

export function padSourceText(folder, pbiText = "") {
  const suggested = readSuggestedPbi(folder);
  return [suggested, pbiText].filter(text => String(text || "").trim()).join("\n");
}
