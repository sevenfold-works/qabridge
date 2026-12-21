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
2. **Paste the PBI.** Enter the number and the whole work item, then choose **Continue**. Tick the recordings to use. To change text that is already saved, choose **Edit PBI text**.
3. **Create the handoff.** Screens on the PBI's site are already ticked. Untick pages that are not part of the test, such as an unrelated email page. **Create handoff.md** writes numbered draft steps from the recording. Read it, choose **Copy handoff**, and paste it into Copilot. Paste Copilot's JSON reply back and choose **Read reply**. Copilot marks steps to leave out, can suggest a missing step, and places each expected result after a step. It does not replace your list.
4. **Review.** Untick, move, edit, or add steps. You own the final list. **Save review document** writes `review.docx` with STEP ids. Edit that file, then **Upload edited document**. Build and approve again after an upload. **+** adds a blank step under that row. The copy button repeats the step under it. You can drag a step by the grip. **Select all** and **Deselect all** tick or clear the list. A step that says `Wait for 5 seconds.` pauses there. The pause before each click starts at 500 milliseconds. Set it to 0 to turn that pause off. Where the work item states the exact text to type, that text replaces `<value>`. If a step still says `<value>`, type the test value yourself. A heading the recording showed can be ticked. That tick becomes a check in the test. **Build test case** writes the manual case, the Azure DevOps CSV, and `steps.json`. Each kept step in that file has the action to run. The Playwright script only runs those steps. Expected results must quote the work item or be a sentence you wrote. Anything else is listed under Gaps. If a control name is wrong, edit the action in `steps.json`. If you change the step sentence, build again. Choose **Approve** when the case and the steps are the ones you want to run.
5. **Run.** **Run test** runs the approved steps. If you change the steps, `steps.json`, or the case, approve again. A sentence change still needs a build first. **Next PBI** clears the form so you can paste another work item. The PBI you just finished stays saved. You do not need to close the window or run `npm start` again.

A sign-in step uses `${QA_USER_ID_<number>}` and `${QA_PASSWORD_<number>}`, for example `${QA_USER_ID_7900}`. Choose **Run values**, enter the user and password, and choose **Save**. They are stored in `.env` on this computer, and the next PBI does not replace them. If a PBI has no pair of its own, the run uses the shared `QA_USER_ID` and `QA_PASSWORD`. Git ignores `.env`. Do not commit it. A value already set in the terminal is used for that run. A sign-in test prints no step text. It reports pass or fail. Turn on **Show the browser** to watch the run. Sign-in values stay off the screen. **Run test** opens the step list. A green check is a finished step. A red cross is where the run stopped. **Show steps** opens that list again. Build the test case again to watch each step as it finishes.

A passing result means the generated test finished. It does not prove the business rule. A failing result means a step or a check did not finish. It is not, by itself, a product defect. Read `case.md` for gaps. When a sign-in test fails, the step that stopped is in the latest `error-context.md` under `pbi/pbi-<number>/runs/`.

## Files for one PBI

The folder is `pbi/pbi-<number>/`.

| File | What it is |
| --- | --- |
| `pbi.txt` | The work item you pasted |
| `screens.json` | Controls captured from the recording |
| `handoff.md` | The only file you give to Copilot |
| `copilot-reply.json` | Copilot's reply, which you paste back |
| `steps.json` | The step list you approved |
| `case.md` | The manual test case, including gaps |
| `<number>.spec.ts` | The Playwright test |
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

Replace `123` with the PBI number. One run does the next missing step. `--menu` lets you redo an earlier step. `--screenshot` saves one picture per check under `pbi/pbi-123/runs/`. `--headed` shows the browser for a sign-in test.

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
