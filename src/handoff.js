import fs from "node:fs";
import path from "node:path";
import { redact } from "./credentials.js";
import { readPbi } from "./folder.js";
import { FILES, pbiId } from "./paths.js";
import { catalogText, parseScreens } from "./screens.js";
import { omitMediaNames, scrubScript } from "./scrub.js";

const KNOWN = new Set([
  FILES.pbi,
  FILES.suggested,
  "description.txt",
  "description.html",
  "acceptance-criteria.txt",
  "acceptance-criteria.html",
  FILES.clicks,
  FILES.screens,
  FILES.handoff,
  FILES.reply,
  FILES.caseFile,
  FILES.note,
  FILES.result,
  FILES.push,
]);

export function extraNotes(folder) {
  return fs
    .readdirSync(folder)
    .filter((name) => name.endsWith(".txt") && !KNOWN.has(name))
    .map((name) => fs.readFileSync(path.join(folder, name), "utf8"))
    .join("\n")
    .trim();
}

function signInPlaceholder(name, folder) {
  const id = pbiId(folder);
  return /^\d{1,15}$/.test(id) ? `\${${name}_${id}}` : `\${${name}}`;
}

export function writeHandoff(folder, secrets = [], journey = "", { draft = "", suggested = "", shared = [] } = {}) {
  const { combined, description, acceptance } = readPbi(folder);
  const names = fs.readdirSync(folder);
  const screenFile = path.join(folder, FILES.screens);
  const screenRaw = fs.existsSync(screenFile) ? fs.readFileSync(screenFile, "utf8") : "";
  let catalog = "";
  if (screenRaw.trim()) {
    catalog = omitMediaNames(catalogText(parseScreens(screenRaw).screens), names);
  }
  const clickFile = path.join(folder, FILES.clicks);
  const script = !catalog && fs.existsSync(clickFile)
    ? omitMediaNames(scrubScript(fs.readFileSync(clickFile, "utf8"), secrets), names)
    : "";
  const notes = extraNotes(folder);
  const parts = [
    "# Copilot handoff",
    "",
    "Use only this file. Do not attach a trace, a video, or a snapshot.",
    "",
    ...(combined !== null
      ? ["## Work item", "", combined]
      : ["## Description", "", description, "", "## Acceptance criteria", "", acceptance]),
  ];
  if (notes) {
    parts.push("", "## Extra notes", "", notes);
  }
  if (suggested) {
    parts.push(
      "",
      "## Suggested PBI",
      "",
      "QABridge wrote this from the recording, in the writing standard. The work item above is the original.",
      "Use the work item to fill a value only when it states that value. Do not invent a value.",
      "Add an expected result only as a sentence from the work item.",
      "Mark a reusable block with the step ids in Draft steps. A block is a run of steps another PBI can repeat, such as sign-in.",
      "If that block is already listed under Shared blocks, use reuse. Otherwise use define.",
      "Return those marks in blocks. Do not put markers in step text.",
      "",
      suggested.trim(),
    );
  }
  if (draft) {
    parts.push(
      "",
      "## Shared blocks",
      "",
      shared.length
        ? shared.map(item => `- ${item.name}`).join("\n")
        : "None saved yet. Mark a repeated run of steps as define.",
    );
  }
  if (draft) {
    parts.push(
      "",
      "## Draft steps",
      "",
      "QABridge wrote these from what the tester did. Typed values were not recorded, so a filled field shows <value>.",
      "When the work item states the exact text for that field, set value on that step to the text, copied from the work item.",
      "Leave value empty when the work item does not state it. Do not invent a value. Do not put a password or a sign-in name in value.",
      "They show what the application did, not what it should do. The tester makes the final list.",
      "Do not rewrite or reorder them. For each step, decide whether it belongs in a test of the work item:",
      "- keep: false for wrong turns, repeats, and steps the work item does not need, with a short reason.",
      "- addSteps for steps the work item needs that are missing. Use the format in How to write steps,",
      '  with only controls from Screens and controls. after is the step id it follows, or "start".',
      "",
      draft,
    );
  } else if (journey) {
    parts.push(
      "",
      "## Recorded journey",
      "",
      "The tester demonstrated these steps. Typed values were not recorded. Use this order to write the steps.",
      "This shows what the application did, not what it should do. Take expected results only from the work item.",
      "If the journey and the work item disagree, follow the work item and describe the difference in gaps.",
      "",
      journey,
    );
  }
  if (catalog) {
    parts.push(
      "",
      "## Screens and controls",
      "",
      "This list identifies locators. It is not a test script. Use a locator only when it appears here.",
      "",
      catalog,
      "",
      "## How to write steps",
      "",
      "Write one action per string, in order. The test opens the first address automatically.",
      "Use the exact control name and copy its [id] when listed. Without an id, use a unique name and role.",
      "A wizard can reuse one dropdown id for every question, because only one question is on screen. Keep that id. Name the question in the step. Do not invent a new id.",
      "Survey choices such as Yes, No, and Select can repeat on later questions. Write the role, as in Click the Yes option. Do not stop to invent a new id.",
      "These examples show the format only. Do not use their names, ids or values unless supplied above:",
      '- "Click the Add Scenario button [add-scenario]."',
      '- "Hover over the Programs link."',
      '- "Click the Reports link."',
      '- "Double-click the Item link."',
      '- "Press Enter."',
      '- "Drag the Card button to the Done button."',
      '- "Accept the alert dialog."',
      '- "Go back." (the browser Back button)',
      '- "Wait for 5 seconds."',
      '- "Enter North in Region [region]."',
      '- "Choose Standard in Plan [plan]." (a native dropdown; name the question when a wizard reuses the id)',
      "For environment sign-in, keep both placeholders exactly as written, including the PBI number. Never ask for or include real credentials.",
      `- "Enter ${signInPlaceholder("QA_USER_ID", folder)} in Username [username]."`,
      `- "Enter ${signInPlaceholder("QA_PASSWORD", folder)} in Password [password]."`,
      "Use the collected sign-in field names and ids. If a field is missing, list it in gaps.",
      "Split menu paths and tasks like 'add and save' into separate clicks and entries.",
      "Use only supplied test values. Never invent a control, a value, or a result. Put missing information in gaps.",
      "Copy expected results from the PBI exactly. Use person only for a written answer from the tester.",
      "",
    );
  } else if (script.trim()) {
    parts.push(
      "",
      "## Click script",
      "",
      "```js",
      script.trim(),
      "```",
      "",
    );
  }
  parts.push(
    "Return only one JSON object for copilot-reply.json. No Markdown fences or explanation. Use this shape:",
    "",
    "```json",
    JSON.stringify(
      draft
        ? {
          title: "",
          preconditions: "",
          stepReview: [{ id: "S1", keep: true, reason: "", value: "" }],
          addSteps: [{ after: "S1", text: "", reason: "" }],
          expectedResults: [{ text: "", source: "pbi", after: "S1" }],
          checks: [{ text: "", source: "pbi" }],
          blocks: [{ name: "SignIn", action: "define", from: "S1", to: "S4" }],
          gaps: [],
        }
        : {
          title: "",
          preconditions: "",
          steps: [],
          expectedResults: [{ text: "", source: "pbi", step: 1 }],
          checks: [{ text: "", source: "pbi" }],
          gaps: [],
        },
      null,
      2,
    ),
    "```",
    "",
    "source is pbi or person. An expected result labeled pbi must be a sentence from the original work item above.",
    draft
      ? "Give stepReview one entry per draft step. after in expectedResults is the step id after which the tester checks that result. blocks is optional. Use [] when nothing should be shared."
      : "step is the number of the step after which the tester checks that result.",
    "",
  );
  const file = path.join(folder, FILES.handoff);
  fs.writeFileSync(file, redact(parts.join("\n"), secrets));
  return file;
}
