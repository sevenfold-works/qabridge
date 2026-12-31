# QABridge

**Record. Reconcile. Automate.**

Turn real application interactions and business requirements into maintainable automated tests.

Record your workflow. Connect your requirements. Let AI identify coverage gaps and generate automation scripts grounded in actual application behavior.

An open-source project by [Sevenfold Works](https://github.com/sevenfold-works).

You record what you do in the application. You paste the work item. QABridge writes draft steps from the recording, and you decide the final list. The test is generated from those steps and the controls that were captured. It does not invent a screen it never saw.

## Install

Install Node.js 20 or newer. From this project folder:

```bash
npm install
npx playwright install chromium
```

Playwright is pinned at 1.61.1. On macOS 12, install Chromium only. A newer Playwright cannot install Chromium there.

## Record, then test

```bash
npm start
```

The guide opens in a browser window. Leave that window open while you work.

1. **Record.** Enter a starting address and a short note if you want them, then choose **Start recording**. A separate browser window opens with a fresh profile. Use the application as you normally would, including Back and new tabs. **Pause** when you need to. Close that window or choose **Stop recording** when you are done. The recording keeps page addresses without parameters, headings, and the names of buttons, links, and fields. It also keeps hover, keyboard keys such as Enter and Escape, double-click, drag, and browser dialogs. Typed values, passwords, and cookies are not saved. Recordings stay in `recordings/` on this computer. You can record before you have a PBI number, and one recording can be used for more than one PBI.
2. **Paste the PBI.** Enter the number and the whole work item, then choose **Continue**. Tick the recordings to use. To change text that is already saved, choose **Edit PBI text**. For wording that builds cleanly, see [Writing a PBI](writing-pbis.md).
3. **Create the handoff.** Screens on the PBI's site are already ticked. Untick pages that are not part of the test, such as an unrelated email page. **Create handoff.md** writes numbered draft steps from the recording, and a suggested PBI in the writing standard. The original work item stays in the handoff. Read it, choose **Copy handoff**, and paste it into Copilot. Paste Copilot's JSON reply back and choose **Read reply**. Copilot marks steps to leave out, can suggest a missing step, places each expected result after a step, and marks reusable blocks. It does not replace your list.
4. **Review.** Untick, move, edit, or add steps. You own the final list. **Save review document** writes `review.docx` with STEP ids. Edit that file, then **Upload edited document**. Build and approve again after an upload. **+** adds a blank step under that row. The copy button repeats the step under it. You can drag a step by the grip. **Select all** and **Deselect all** tick or clear the list. A step that says `Wait for 5 seconds.` pauses there. The pause before each click starts at 500 milliseconds. Set it to 0 to turn that pause off. Where the work item states the exact text to type, that text replaces `<value>`. If a step still says `<value>`, type the test value yourself. A heading the recording showed can be ticked. That tick becomes a check in the test. **Build test case** writes the manual case, the Azure DevOps CSV, and `steps.json`. Each kept step in that file has the action to run. The Playwright script only runs those steps. Expected results must quote the work item or be a sentence you wrote. Anything else is listed under Gaps. If a control name is wrong, edit the action in `steps.json`. If you change the step sentence, build again. Choose **Approve** when the case and the steps are the ones you want to run.
5. **Run.** **Run test** runs the approved steps. If you change the steps, `steps.json`, or the case, approve again. A sentence change still needs a build first. **Next PBI** clears the form so you can paste another work item. The PBI you just finished stays saved. You do not need to close the window or run `npm start` again.
6. **Power Automate Desktop.** After you approve, **Copy PAD flow** copies a desktop flow. Follow [Power Automate Desktop](#power-automate-desktop) to paste it on Windows.

A sign-in step uses `${QA_USER_ID_<number>}` and `${QA_PASSWORD_<number>}`, for example `${QA_USER_ID_7900}`. Choose **Run values**, enter the user and password, and choose **Save**. They are stored in `.env` on this computer, and the next PBI does not replace them. If a PBI has no pair of its own, the run uses the shared `QA_USER_ID` and `QA_PASSWORD`. Git ignores `.env`. Do not commit it. A value already set in the terminal is used for that run. A sign-in test prints no step text. It reports pass or fail. Turn on **Show the browser** to watch the run. Sign-in values stay off the screen. **Run test** opens the step list. A green check is a finished step. A red cross is where the run stopped. **Show steps** opens that list again. Build the test case again to watch each step as it finishes.

A passing result means the generated test finished. It does not prove the business rule. A failing result means a step or a check did not finish. It is not, by itself, a product defect. Read `case.md` for gaps. When a sign-in test fails, the step that stopped is in the latest `error-context.md` under `pbi/pbi-<number>/runs/`.

The PAD flow is written when you build. Paste it only after you approve the steps. A PAD run is separate from **Run test**. Check the PAD flow on the Windows machine that will run it.

## Power Automate Desktop

QABridge writes Robin text, the same text PAD uses when you copy actions. You paste that text into a new desktop flow. There is no separate PAD import file.

### Before you paste

1. Use a Windows computer with Power Automate Desktop installed.
2. Install Google Chrome and the [Power Automate browser extension](https://learn.microsoft.com/en-us/power-automate/desktop-flows/install-browser-extensions) for Chrome.
3. Build the test case, then **Approve**.
4. Before the first PAD run, fill the blank variables at the top of Main:
   - `ExcelFilePath` pointing at `<number>.xlsx`, plus `ResultSheet` and `DataTable`
   - `SqlConnectionString`
   - `UserID` and `Password`
   PAD does not read QABridge's `.env` file. Do not put a real password into a file you commit.
5. If a step still needs a typed value, fill that value in the flow before you run it. A leftover `<value>` stops the flow.

### Paste the flow

1. In the QABridge guide, choose **Copy PAD flow**. You can also open `pbi/pbi-<number>/<number>.robin` in Notepad and copy the whole file.
2. Open Power Automate Desktop.
3. Choose **New flow**. Give it a name, such as `PBI 123`.
4. Create a subflow for every file the guide lists, including `SignIn`, `PBI123`, and `ReadTestDataIntoVariables`. Paste each file into the subflow with that same name. Do this before you paste Main.
5. Click the empty Main workspace in the designer.
6. Paste with **Ctrl+V**, or right-click the workspace and choose **Paste**.
7. Check that the actions appear as PAD blocks, not as one comment. Save the flow.

Paste into an empty flow. If the workspace already has actions, create a new flow and paste there.

A later PBI that uses the same sign-in page keeps the existing shared file. Paste that same `SignIn` subflow into the new PAD flow, then paste the new Main. QABridge does not write login again unless the sign-in page or its controls changed.

If the whole paste does not land, copy a few actions at a time and paste those. Keep the same order.

Copy the whole file, comments included. PAD keeps the comments and turns each action line into a block.

### Run it

1. Leave Chrome available for the Power Automate extension.
2. In PAD, choose **Run**.
3. Watch the first run. A missing control, a missing sign-in variable, or a missing browser extension stops the flow.
4. If you change steps in QABridge, build and approve again, then paste the new flow into a new empty PAD flow.

A PAD pass means that flow finished. It does not prove the business rule. Read `case.md` for gaps.

The flow uses native PAD browser actions: Populate text field, Press button, Click link, Set drop-down list value, Wait for web page content, If web page contains, and Get details of web page. Each UI element uses a PAD CSS selector, including `a[href*="/path"]` when a link has no id. Each action has a comment so the QA team can recapture the UI element in PAD. Drag and drop is left for the QA team to record in PAD.

Main follows the usual QA shape: blank setup variables, an Excel SQL loop, named subflows, and Pass or Fail written back with an UPDATE on the result sheet. Excel is opened with an ACE OLEDB SQL connection, not the Excel app. The result sheet uses ValidationStep, TestResult, and DateModified.

## Files for one PBI

The folder is `pbi/pbi-<number>/`.

| File | What it is |
| --- | --- |
| `pbi.txt` | The work item you pasted |
| `suggested-pbi.txt` | The suggested PBI, with reusable marks after Copilot replies |
| `screens.json` | Controls captured from the recording |
| `handoff.md` | The only file you give to Copilot |
| `copilot-reply.json` | Copilot's reply, which you paste back |
| `steps.json` | The step list you approved |
| `case.md` | The manual test case, including gaps |
| `<number>.spec.ts` | The Playwright test |
| `<number>.robin` | The Power Automate Desktop flow for this PBI |
| `<number>.xlsx` | Excel workbook with `DataTable` sample rows and `Results` steps for the PAD run |
| `common/SignIn.robin` | Shared sign-in, when the steps log in. Later PBIs reuse this file when the sign-in page is the same |
| `<number>-test-case.csv` | The Azure DevOps import file |
| `result.txt` | Pass or fail for the last run |

Give Copilot `handoff.md` only. Do not attach a trace, a video, or a screenshot.

## The terminal, if you prefer it

The same folder can be driven without the guide:

```bash
node src/cli.js 123
node src/cli.js 123 --menu
node src/cli.js 123 --screenshot
node src/cli.js 123 --headed
```

Replace `123` with the PBI number. One run does the next missing step. `--menu` lets you redo an earlier step. `--screenshot` saves one picture per check under `pbi/pbi-123/runs/`. `--headed` shows the browser for a sign-in test. After the case is built, the PAD flow is `pbi/pbi-123/123.robin`. If the case signs in, the shared login is `common/SignIn.robin`. Paste those files with the steps in [Power Automate Desktop](#power-automate-desktop).

Pull a work item, or push a finished result, only when you mean to talk to Azure DevOps. Create each token for one organization. The steps are on Microsoft's page: [Use personal access tokens](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate?view=azure-devops).

```bash
export AZURE_DEVOPS_READ_PAT=
node src/cli.js 123 --pull <org> <project>
```

The read token needs Work items (read), scope `vso.work`.

```bash
export AZURE_DEVOPS_WRITE_PAT=
node src/cli.js 123 --push <org> <project> <plan-id> <suite-id>
```

The write token needs Work items (read and write), scope `vso.work_write`, and Test management (read and write), scope `vso.test_write`. The plan and the suite must already exist. Do not commit either token or `.env`.

## Tests

```bash
npm test
```

`npm run test:flow` records a local app, builds a case from a sample reply, and checks a pass and a failure.

**Advanced · Screen checklist** in the guide is the earlier path: a suggested screen list, confirmations, and the offline Staff portal. The path above is the one to use for a new PBI.

## License

Copyright 2026 Sevenfold Works

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
