import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

const STEP = /^(STEP-\d{3,4})\s*\|\s*(keep|skip)\s*\|\s*(.+)$/i;

export function stepCode(index) {
  return `STEP-${String(index + 1).padStart(3, "0")}`;
}

export function reviewText(id, plan) {
  const lines = [
    "QABridge review document",
    `PBI: ${id}`,
    "Approval: not approved",
    "Edit the keep/skip flag or the step sentence. Keep the STEP id.",
    "Expected results stay Unverified unless they come from the PBI or you write them.",
    "",
  ];
  (plan || []).forEach((step, index) => {
    lines.push(`${stepCode(index)} | ${step.keep === false ? "skip" : "keep"} | ${step.text}`);
  });
  return `${lines.join("\n")}\n`;
}

export function parseReview(text) {
  const steps = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const match = line.trim().match(STEP);
    if (!match) continue;
    steps.push({ code: match[1].toUpperCase(), keep: match[2].toLowerCase() === "keep", text: match[3].trim() });
  }
  if (!steps.length) throw new Error("No STEP lines found. Keep each line as STEP-001 | keep | sentence.");
  return steps;
}

export function applyReview(plan, parsed) {
  const byCode = new Map(parsed.map(item => [item.code, item]));
  const next = (plan || []).map((step, index) => {
    const item = byCode.get(stepCode(index));
    if (!item) return { ...step, keep: false };
    return { ...step, keep: item.keep, text: item.text || step.text };
  });
  for (const item of parsed) {
    const index = Number(item.code.slice(5)) - 1;
    if (index >= 0 && index < next.length) continue;
    next.push({ id: `T${next.length + 1}`, text: item.text, keep: item.keep, reason: "", source: "tester" });
  }
  return next;
}

function crc32(buf) {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function zipStore(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const data = Buffer.from(file.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);
    offset += local.length + name.length + data.length;
  }
  const dirBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, dirBuf, end]);
}

function xmlEscape(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function reviewDocx(text) {
  const paragraphs = String(text).split(/\n/).map(line =>
    `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r></w:p>`).join("");
  return zipStore([
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: "word/document.xml", data: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>` },
  ]);
}

function unzipXml(buf) {
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const comp = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extra = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString();
    const start = offset + 30 + nameLen + extra;
    const data = buf.subarray(start, start + comp);
    if (name === "word/document.xml") {
      return (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    }
    offset = start + comp;
  }
  throw new Error("That Word file has no readable STEP lines.");
}

export function textFromUpload(name, raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw || ""), "utf8");
  if (/\.docx$/i.test(name || "") || buf.subarray(0, 2).toString() === "PK") {
    const xml = unzipXml(buf);
    const texts = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(match => match[1]
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
    if (!texts.length) throw new Error("That Word file has no readable STEP lines.");
    return texts.join("\n");
  }
  return buf.toString("utf8");
}

export function writeReviewFiles(folder, id, plan) {
  const text = reviewText(id, plan);
  fs.writeFileSync(path.join(folder, "review.html"), `<!doctype html><meta charset="utf-8"><title>QABridge review ${id}</title><pre>${xmlEscape(text)}</pre>\n`);
  fs.writeFileSync(path.join(folder, "review.docx"), reviewDocx(text));
  return text;
}
