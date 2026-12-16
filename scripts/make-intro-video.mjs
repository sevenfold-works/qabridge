import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchGuide } from "../src/guide.js";
import { childEnv } from "../src/record.js";

// YouTube intro: paced UI walkthrough + Samantha voiceover. No secrets on screen.
const root = fileURLToPath(new URL("../", import.meta.url));
const outDir = process.env.INTRO_OUT
  ? path.resolve(process.env.INTRO_OUT)
  : path.join(process.env.HOME, "Desktop", "qabridge-intro");
const work = fs.mkdtempSync("/tmp/qabridge-intro-");
const narrationText = `Hi. This is QABridge.

It helps manual QA testers prepare test artifacts from a product backlog item and a live site: readable steps, an Azure DevOps import file, and a Playwright script.

First, record your exploration. A fresh browser window opens. Use the application normally. QABridge captures page addresses, headings, and the names of buttons, links, and fields. It never saves typed values, passwords, or cookies. You can pause when you need to. Close the window or press Stop when you are done. Recording does not need a PBI, so a business analyst can capture it and hand it over later.

Next, paste the work item. Tick one or more recordings. If something is missing, record just that part and tick it too. One comprehensive recording can be reused across many PBIs.

Create the handoff. QABridge writes numbered draft steps from what you did. Read it, copy it into Copilot, then paste the reply. Copilot only marks steps to leave out, suggests missing ones, and places each expected result.

Then review. You own the list. Untick, rearrange, edit, or add steps. Replace any placeholder value with your test data. Build the test case. Approve. Run. No AI is needed at run time.

That is QABridge: capture once, reuse across work items, and keep the tester in charge of the artifacts.`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "narration.txt"), `${narrationText}\n`);

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", chunk => { err += chunk; });
    child.on("error", reject);
    child.on("close", code => (code === 0 ? resolve() : reject(new Error(`${cmd} failed (${code}): ${err.slice(-800)}`))));
  });
}

async function sayToWav(text, wav) {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (key) {
    // Sarah — clear female English voice available on the free API plan.
    const voice = process.env.ELEVENLABS_VOICE_ID?.trim() || "EXAVITQu4vr4xnSDxMaL";
    const mp3 = wav.replace(/\.wav$/, ".mp3");
    const body = JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.42, similarity_boost: 0.78, style: 0.15, use_speaker_boost: true },
    });
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body,
    });
    if (!res.ok) throw new Error(`ElevenLabs TTS failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
    fs.writeFileSync(mp3, Buffer.from(await res.arrayBuffer()));
    await run("ffmpeg", ["-y", "-i", mp3, wav]);
    return;
  }
  const aiff = wav.replace(/\.wav$/, ".aiff");
  await run("say", ["-v", "Samantha", "-r", "175", "-o", aiff, text]);
  await run("ffmpeg", ["-y", "-i", aiff, wav]);
  fs.rmSync(aiff, { force: true });
}

function durationOf(file) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", chunk => { out += chunk; });
    child.on("close", code => (code === 0 ? resolve(Number(out.trim())) : reject(new Error("ffprobe failed"))));
  });
}

const page = (title, body) => `<!doctype html><title>${title}</title>
<style>
  body{font:16px/1.45 system-ui,sans-serif;margin:0;background:#f4f1ea;color:#1c1917}
  main{max-width:720px;margin:48px auto;padding:0 24px}
  h1{font-size:32px;margin:0 0 12px}
  nav{display:flex;gap:16px;flex-wrap:wrap;margin:20px 0}
  label{display:block;margin:10px 0 4px}
  input{font:inherit;padding:8px;width:min(320px,100%)}
  button{font:inherit;padding:8px 14px;cursor:pointer}
</style>
<main><h1>${title}</h1>${body}</main>`;

function serve(handler) {
  const server = http.createServer((req, res) => {
    const body = handler(req.url.split("?")[0]);
    res.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(body ?? "missing");
  });
  return new Promise(done => server.listen(0, "127.0.0.1", () => done(server)));
}

const wait = ms => new Promise(done => setTimeout(done, ms));
const titleHtml = `<!doctype html><html><head><meta charset=utf-8>
<style>
  html,body{height:100%;margin:0}
  body{
    display:grid;place-items:center;text-align:center;
    background:radial-gradient(1200px 700px at 20% 10%,#ffe8d6 0%,#f4f1ea 45%,#e7eef5 100%);
    color:#1c1917;font-family:"Iowan Old Style","Palatino Linotype",Palatino,serif;
  }
  .brand{font-size:64px;letter-spacing:.02em;margin:0}
  .line{font:22px/1.45 "Segoe UI",system-ui,sans-serif;color:#44403c;max-width:34em;margin:18px auto 0}
  .tag{font:14px/1.4 "Segoe UI",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#9a3412;margin:0 0 18px}
</style></head><body><div>
  <p class="tag">Intro</p>
  <h1 class="brand">QABridge</h1>
  <p class="line">From a PBI and a live site to a test case, an Azure DevOps CSV, and a Playwright script — with the tester in charge.</p>
</div></body></html>`;
const endHtml = `<!doctype html><html><head><meta charset=utf-8>
<style>
  html,body{height:100%;margin:0}
  body{display:grid;place-items:center;text-align:center;background:#1c1917;color:#fafaf9;font-family:"Segoe UI",system-ui,sans-serif}
  h1{font:48px/1.1 "Iowan Old Style",Palatino,serif;margin:0}
  p{font-size:20px;opacity:.85;max-width:28em;margin:16px auto 0}
</style></head><body><div>
  <h1>QABridge</h1>
  <p>Capture once. Reuse across PBIs. Keep the tester in charge.</p>
</div></body></html>`;

const voiceName = process.env.ELEVENLABS_API_KEY?.trim() ? "ElevenLabs Sarah" : "Samantha";
console.log(`Generating narration (${voiceName})…`);
const voicePath = path.join(work, "voice.wav");
await sayToWav(narrationText, voicePath);
const voiceSeconds = await durationOf(voicePath);
console.log(`Narration ${voiceSeconds.toFixed(1)} s`);

const cwd = fs.mkdtempSync(path.join(root, "qa intro "));
const login = { QA_USER_ID: "demo-user", QA_PASSWORD: "demo-pass" };
const help = await serve(url => url === "/help.htm" ? page("Help center", "<p>Other site</p>") : null);
const helpUrl = `http://127.0.0.1:${help.address().port}/help.htm`;
const app = await serve(url => ({
  "/index.htm": page("Staff sign in", `<label for="username">Username</label><input id="username">
    <label for="password">Password</label><input id="password" type="password">
    <button id="signin" onclick="location.href='/apps.htm'">Sign in</button>`),
  "/apps.htm": page("My applications", `<nav><a href="/apps/attendance.htm">Attendance</a>
    <a href="/apps/enrollment.htm">Enrollment</a><a href="/apps/reports.htm">Reports</a>
    <a href="${helpUrl}" target="_blank">Help center</a><a href="/signed-out.htm">Sign out</a></nav>`),
  "/apps/attendance.htm": page("Attendance", "<p>Today</p>"),
  "/apps/enrollment.htm": page("Enrollment", "<p>Students</p>"),
  "/apps/reports.htm": page("Reports", "<p>Daily</p>"),
  "/signed-out.htm": page("Signed out", "<p>Bye</p>"),
})[url]);
const base = `http://127.0.0.1:${app.address().port}`;
const pbi = `Application URL: ${base}/index.htm
Staff can open their applications from one listing.
Acceptance criteria:
After signing in, the heading My applications is shown.
Clicking the Attendance link opens /apps/attendance.htm and shows the heading Attendance.
Clicking the Enrollment link opens /apps/enrollment.htm and shows the heading Enrollment.
Clicking the Reports link opens /apps/reports.htm and shows the heading Reports.
Clicking the Sign out link opens /signed-out.htm and shows the heading Signed out.`;

console.log("Recording walkthrough…");
const guide = await launchGuide({
  cwd,
  headless: true,
  env: childEnv({ ...process.env, ...login }, true),
});
const browser = guide.context().browser();
guide.setDefaultTimeout(60000);
await guide.setViewportSize({ width: 1280, height: 720 });

const frames = path.join(work, "frames");
fs.mkdirSync(frames);
let frame = 0;
const hold = async (file, seconds) => {
  const copies = Math.max(1, Math.round(seconds * 2));
  const first = path.join(frames, `f${String(frame++).padStart(4, "0")}.png`);
  fs.copyFileSync(file, first);
  for (let i = 1; i < copies; i += 1) {
    fs.copyFileSync(first, path.join(frames, `f${String(frame++).padStart(4, "0")}.png`));
  }
};
const shotOf = async (target, seconds = 1.2) => {
  const file = path.join(work, "frame.png");
  await target.screenshot({ path: file, type: "png" });
  await hold(file, seconds);
};
const shot = (seconds = 1.2) => shotOf(guide, seconds);
const card = async (html, seconds) => {
  const cardPage = await guide.context().newPage();
  await cardPage.setViewportSize({ width: 1280, height: 720 });
  await cardPage.setContent(html, { waitUntil: "domcontentloaded" });
  const file = path.join(work, "card.png");
  await cardPage.screenshot({ path: file });
  await cardPage.close();
  await hold(file, seconds);
  await guide.bringToFront();
};

const see = (id, text) => guide.locator(`#${id}`).filter({ hasText: text }).waitFor({ timeout: 60000 });

await card(titleHtml, 8);
await shot(3);
await guide.fill("#start-url", `${base}/index.htm`);
await guide.fill("#rec-note", "Sign in and apps");
await shot(3.5);
await guide.click("#rec-start");
await see("rec-state", "Recording");
await shot(2.5);

const recContext = browser.contexts().find(c => c !== guide.context());
const tab = recContext.pages()[0];
tab.setDefaultTimeout(10000);
await tab.setViewportSize({ width: 1100, height: 700 });
await tab.getByRole("heading", { name: "Staff sign in" }).waitFor();
await wait(600);
await shotOf(tab, 2);
await tab.fill("#username", "demo");
await tab.fill("#password", "demo");
await shotOf(tab, 2);
await tab.click("#signin");
await tab.getByRole("heading", { name: "My applications" }).waitFor();
await wait(600);
await shotOf(tab, 2.5);
for (const name of ["Attendance", "Enrollment", "Reports"]) {
  await tab.getByRole("link", { name, exact: true }).click();
  await tab.getByRole("heading", { name }).waitFor();
  await wait(900);
  await shotOf(tab, 1.4);
  await tab.goBack();
  await tab.getByRole("heading", { name: "My applications" }).waitFor();
  await wait(900);
}
await tab.getByRole("link", { name: "Sign out" }).click();
await tab.getByRole("heading", { name: "Signed out" }).waitFor();
await wait(500);
await shotOf(tab, 2);
await tab.close();
await guide.locator("#rec-live").waitFor({ state: "hidden" });
await guide.locator("#rec-list input").first().waitFor({ state: "attached" });
await shot(4);

await guide.fill("#flow-number", "9100");
await guide.locator("#flow-number").dispatchEvent("change");
await guide.locator("#flow:not([inert])").waitFor();
await guide.fill("#flow-text", pbi);
await shot(5);
await guide.click("#flow-continue");
await guide.locator("#flow-screens label").first().waitFor();
await shot(4);
await guide.click("#flow-handoff");
await see("handoff-path", "handoff.md");
await shot(5);

const folder = path.join(cwd, "pbi", "pbi-9100");
const { draft } = JSON.parse(fs.readFileSync(path.join(folder, "recording.json"), "utf8"));
const idOf = text => draft.find(step => step.text === text)?.id;
const ac = pbi.split("\n").slice(3);
const reply = {
  title: "Open each application from the listing",
  preconditions: "Staff sign-in page is open.",
  stepReview: draft.map(step => ({ id: step.id, keep: true, reason: "" })),
  addSteps: [],
  expectedResults: [
    { text: ac[0], source: "pbi", after: idOf("Click the Sign in button [signin].") },
    { text: ac[1], source: "pbi", after: idOf("Click the Attendance link.") },
    { text: ac[2], source: "pbi", after: idOf("Click the Enrollment link.") },
    { text: ac[3], source: "pbi", after: idOf("Click the Reports link.") },
    { text: ac[4], source: "pbi", after: idOf("Click the Sign out link.") },
  ],
  checks: [],
  gaps: ["The PBI does not say which user account to use."],
};
await guide.fill("#flow-reply", JSON.stringify(reply, null, 2));
await shot(4);
await guide.click("#flow-read");
await guide.locator("#flow-steps li").first().waitFor();
await shot(7);
await guide.click("#flow-build");
await see("build-summary", "automated checks");
const summary = await guide.innerText("#build-summary");
const problem = await guide.innerText("#build-problem");
if (!/0 unresolved/.test(summary)) {
  const saved = JSON.parse(fs.readFileSync(path.join(folder, "recording.json"), "utf8"));
  const stepsFile = JSON.parse(fs.readFileSync(path.join(folder, "steps.json"), "utf8"));
  const screens = JSON.parse(fs.readFileSync(path.join(folder, "screens.json"), "utf8"));
  throw new Error([
    `Build left unresolved steps: ${summary}`,
    problem,
    "Draft:",
    ...saved.draft.map(s => `${s.id} ${s.text}`),
    "Screens:",
    ...screens.screens.map(s => `${s.url} :: ${s.controls.map(c => `${c.role}:${c.name}`).join(", ")}`),
    "Back events:",
    String(saved.draft.length && (JSON.parse(fs.readFileSync(path.join(cwd, "recordings", saved.sources[0], "recording.json"), "utf8")).events.filter(e => e.type === "back").length)),
  ].join("\n"));
}
await shot(6);
await guide.locator("#flow-approve").waitFor({ state: "visible" });
await guide.click("#flow-approve");
await guide.locator("#step-run").waitFor();
await shot(3);
await guide.click("#flow-run");
await see("run-verdict", "passed");
await shot(5);
await card(endHtml, 6);

await browser.close();
help.close();
app.close();
fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });

console.log(`Stitched ${frame} frames…`);
const silent = path.join(work, "video-silent.mp4");
await run("ffmpeg", [
  "-y", "-framerate", "2", "-i", path.join(frames, "f%04d.png"),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30",
  "-vf", "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2",
  silent,
]);
const videoSeconds = await durationOf(silent);
console.log(`Silent video ${videoSeconds.toFixed(1)} s, voice ${voiceSeconds.toFixed(1)} s`);

const target = Math.max(videoSeconds, voiceSeconds) + 0.8;
const finished = path.join(outDir, "qabridge-intro.mp4");
await run("ffmpeg", [
  "-y",
  "-i", silent,
  "-i", voicePath,
  "-filter_complex",
  `[0:v]setpts=PTS*${(target / videoSeconds).toFixed(4)},fps=30,format=yuv420p[v];` +
  `[1:a]apad=whole_dur=${target.toFixed(2)}[a]`,
  "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-profile:v", "high", "-crf", "20", "-preset", "medium",
  "-c:a", "aac", "-b:a", "192k",
  "-movflags", "+faststart",
  "-t", String(target.toFixed(2)),
  finished,
]);

assert.ok(fs.existsSync(finished));
const finalSeconds = await durationOf(finished);
const sizeMb = (fs.statSync(finished).size / (1024 * 1024)).toFixed(1);
fs.writeFileSync(path.join(outDir, "README.txt"), `QABridge intro video
File: ${finished}
Duration: ${finalSeconds.toFixed(1)} s
Size: ${sizeMb} MB
Voice: ${voiceName}${process.env.ELEVENLABS_API_KEY?.trim() ? " (EXAVITQu4vr4xnSDxMaL / eleven_multilingual_v2)" : " (macOS, rate 175)"}
Resolution: 1280x720
Narration script: narration.txt in this folder

YouTube tip: upload as 720p or higher. Suggested chapters:
0:00 Intro
0:20 Record
0:50 Paste PBI
1:10 Handoff and reply
1:30 Review, build, run
`);
fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
console.log(`Wrote ${finished} (${finalSeconds.toFixed(1)} s, ${sizeMb} MB)`);
