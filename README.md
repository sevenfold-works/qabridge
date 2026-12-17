# QABridge

**Record. Reconcile. Automate.**

Turn real application interactions and business requirements into maintainable automated tests.

Record your workflow. Connect your requirements. Let AI identify coverage gaps and generate automation scripts grounded in actual application behavior.

An open-source project by [Sevenfold Works](https://github.com/sevenfold-works).

Start with a work item (PBI). QABridge suggests a checklist of screens to visit. You decide what belongs on the list.

The local guide takes any PBI from planning through screen confirmation, test review, runs and results. The sample Staff portal works offline; other applications open in a live browser window. The [terminal workflow](#each-time-you-run) remains available. Azure DevOps is optional. See the [design](DESIGN.md) for the guide and pilot plan.

## QA

You still write the requirement, and you still open the screens. The command writes the files around that.

Use the same PBI number every time. `123` is the sample. Your folder will be `pbi/pbi-123`.

### Once, on your machine

Install Node.js 20 or newer. From this project folder:

```bash
npm install
npx playwright install chromium
```

On macOS 12, install Chromium only. Do not install a newer Playwright than this project already has.

### Record, then test (experimental branch)

`npm start` opens **Record, then test**:

1. **Record.** Optionally enter a starting address and a short note, then choose **Start recording**. A separate browser window opens with a fresh profile. Use the application normally, including Back and new tabs. Pause when needed. Close that window or press **Stop recording** when you're done. Every site in that window is recorded: page addresses without parameters, headings, and button, link and field names. Typed values, passwords and cookies are never saved. Recordings stay in `recordings/` on this computer. Each recording in the list has **Archive** and **Delete** (click twice each). Archive moves it to `recordings/archive/`, so you can put it back by hand. Delete erases it for good. PBIs built from either keep their steps. Recording doesn't need a PBI, so anyone (for example a business analyst) can do it, and one recording can be reused for many PBIs.
2. **Paste the PBI.** Enter the number and the whole work item. Tick the recordings to use. To cover a gap, record just the missing part and tick it too. To change the saved PBI text, choose **Edit PBI text**. Creating the handoff then moves that PBI's earlier files, including the old text, into a `previous-…` folder, and Copilot must reply again.
3. **Interpret.** Screens on the PBI's site are preselected. Untick anything unrelated, such as sign-in or email pages. **Create handoff.md** turns the recordings into numbered draft steps. Read it, confirm, copy it into Copilot, then paste Copilot's JSON reply and choose **Read reply**. Copilot only marks steps to leave out, suggests missing ones, and places each expected result after a step.
4. **Review and approve.** You see the draft steps with Copilot's marks. Untick, move, edit or add steps; you own the final list. A `<value>` the work item already states is filled in from the reply. Replace any that are still `<value>`. Under each step you also see the page the recording showed after it. Tick a heading to approve it as your own expected result; QABridge then adds an automated check for it. Unticked headings are listed in the test case as "seen when recorded" for information only. A page that opened in a new tab can't be checked by the script. **Build test case** writes the test case, the Azure DevOps CSV and the Playwright script without AI. Expected results must quote the PBI or come from you; anything else is dropped and listed under Gaps. Approve the case and script.
5. **Run.** Runs the approved script. Change the steps or either file and you'll need to build and approve again. Earlier outputs for the same PBI are moved to `previous-<time>/`, not deleted. **Next PBI** starts another one in the same window. This PBI stays saved. You do not need to close the window or run `npm start` again. Tick the same recording or record a new one.

Sign-in fields use `${QA_USER_ID}` and `${QA_PASSWORD}`. Choose **Run values** in the guide to save them on this computer. A sign-in test prints no step text when it runs. Reproduce with `npm run test:flow`: it makes two recordings of a local test app, uses a reply written the way Copilot would answer, edits the steps, checks a clean pass and an intentional failure, then reruns.

The checklist and the earlier Record & interpret screens are under **Advanced · Screen checklist**.

### Earlier Record & Interpret trial

`npm start` opens the guide. Paste a PBI or open one. The **offline Staff portal** and **live ParaBank demo** open on the recording path. If you saved a recording, open it directly. No screen confirmations are required. **Advanced · Use a screen checklist** opens the older guided path. Other sites and mixed destinations still use the checklist.

**ParaBank:** Choose **Open PBI → 12926**, check the authorization box and choose **Start ParaBank recording**. This opens `https://parabank.parasoft.com/parabank/index.htm` directly. Use demo data only. Actions you perform on this site can change the demo account. To try navigation without signing in, open About Us, go Back and choose **Stop & interpret**.

For checks like “When I click the Show history button, I should see the heading Past orders”, the guide can offer extra labels from the PBI. **Only opt in if every listed label is public**: those labels become available to the demo browser and can appear in the saved case. Leave it unchecked otherwise. The recorder still keeps a click with its label withheld. It does not collect typed values, paragraphs or URL parameters. The list of permitted pages does not change.

Review **Recording limitations** separately from differences with the PBI. A missing click or unreadable heading is not a failed test. **Save manual case** keeps the journey and recognized checks locally. To add a reference later, choose **Open saved ParaBank case → Edit visit references**, select a recorded step and save. This keeps the old case file and does not turn missing evidence into a pass. It cannot recover events the old recorder missed. Check any unrecognized requirements in the original PBI.

ParaBank recording has no AI export, generated script or automatic replay. The existing terminal sample is separate; running that sample can create an account and pay a bill.

**Offline Staff portal:**

1. Enter an unused PBI number and choose **Try an example**. Select **Hide Corrections during exploration** to demonstrate a defect.
2. Choose **Start recording**. In the portal, sign in as sample staff and visit Reservations, Training and Reports. On Training, open and close account details. Use browser Back after each application. Sign out.
3. Choose **Stop & interpret** in the guide. Check the visits on the left against the requirements on the right. A missing Corrections must still produce a check for Corrections. The sample does not say which account details to expect, so that check stays manual.
4. Keep one test or choose **Use suggested split** and **Edit scenarios**. Change a visit assignment or mark a check manual as needed. Check the resulting test case. Missing transitions block approval; discard and repeat the visit if needed.
5. **Approve and save** saves the reviewed version without running it. Choose **Run & results**. The portal normally has four options; **Practice a failure** removes Corrections for that run. Rerun without the defect. After restarting, choose **Open PBI → Open approved recording**.

No AI is required. The optional handoff contains the PBI, check numbers and selected observations. Inspect it before allowing clipboard copy. Use only an approved tool. Pasted suggestions can group checks, link them to events and ask questions; they cannot supply code, actions, expected values or approval.

**Staff portal limits:** local rules cover the sample portal, not general business language. It captures tab changes and certain test-data references in technical tests, but only single-tab link/button actions and Back/Forward are replayed. Unrecognized actions, embedded frames and missing transitions are gaps. Pausing stops collection; navigating while paused can leave a gap. No real sign-in, traces, screenshots, video or Azure uploads are involved in the offline trial.

**Local data:** discard drops the unsaved recording, not the PBI draft. Raw events are not written to disk. Approved journeys, test cases, scripts and history stay under `pbi/pbi-<number>/practice-reviews/` until removed. Keep this folder private. To retire a trial, close the guide and remove only its dedicated synthetic PBI folder after checking that nothing there is needed. This also removes its draft and run history.

**Reproduce:** `npm run test:record` uses a temporary project, exercises both portal variants, checks approval and restart, and runs the exported file against both versions. Use `npm run test:record -- --compare --repeat` to include the original guided route and ten clean executions. `npm test` covers recorder edge cases, interpretation and existing workflows. Script timings are not measurements of tester effort.

### Plan your screens

```bash
npm start
```

1. Choose **Open PBI** to continue saved work. For a new PBI, enter its number and paste the description and acceptance criteria together on the left. **Try an example** fills in sample text.
2. If recording is offered, choose **Advanced · Use a screen checklist**. Review the suggested screens on the right. Click a name to change it. Use the arrows to reorder screens, **×** to remove one, or **Add screen** for anything missing. After you edit the list, changes to the PBI won't replace your work. Choose **Review new suggestions** to add more.
3. For a simple PBI, choose **Save checklist**. For several goals, try **Organize scenarios** first. Saving sets the screen order for the next manual visit. It does not open the application or run a test. Close the guide before using the next command in the same terminal.

The guide uses local rules, not AI. It saves drafts once you enter a new number and some text. If you enter the number last, press Enter. Wait for **Saved locally** before closing. Reopen with `npm start` and **Open PBI**.

New work items use `pbi.txt`. Older two-file PBIs and PBIs with existing test files keep their original text read-only in the guide. You can still edit their checklists. Don't paste passwords or personal data.

### Organize scenarios (optional)

Try the example with a new PBI number. Choose **Organize scenarios**, then **Reservations**. The right side shows the checks, how to start this scenario on its own and which screens it uses.

- The guide looks for acceptance criteria, numbered items and different conditions. Without a separate acceptance criteria section, it uses the whole PBI. Review the suggestions against the original wording.
- Rename, split, merge or reorder scenarios. Use **Change checks** and **Change screens** to share a check or screen across scenarios. For example, each application can have the same check for returning to the list.
- Give each scenario a starting point, at least one check and at least one screen. Assign every check to at least one scenario before saving the separate plan. Incomplete drafts still save locally.
- **Keep one test** sets the split aside. Switch back to **Organize scenarios** to restore it. If you edit the PBI, review new or changed checks and any affected starting points.

In practice mode the guide can generate a separate test for each scenario with automated checks. The terminal workflow still uses the full screen checklist and generates one test.

### Confirm screens

1. Run `npm start`, save a checklist, then choose **Confirm screens**. For an offline try, enter an unused PBI number and choose **Try an example** first.
2. A second Chromium window opens. The sample Staff portal needs no credentials. For any other PBI, that window is a normal browser — go to each real page yourself.
3. Select a checklist item on the left. When the page looks right, choose **Confirm screen**. Use **Not this screen**, Back, Forward, Refresh or type an address and choose **Go** when you need to correct course.
4. **Skip for now** leaves the screen open for review. You can return to it, undo a confirmation or confirm it again. If you organized scenarios, use the filter on the left. A shared screen needs one confirmation.

To try a dialog without an address change on the sample portal, add **Account details** to the checklist after **Training**. On Training, choose **View account details**. The heading changes while the address stays the same.

Confirmations stay in `screen-plan.json`. For real applications they also write `screens.json` so the terminal workflow can continue from the same visit. Nothing is sent to Copilot and nothing counts as a test result until you review and run. Wait for **Saved locally** before closing. Reopen the PBI and choose **Confirm screens** to resume.

### Review a practice test

1. Confirm every screen, then choose **Review test**. To try this offline, use **Try an example** on a new PBI and keep the sample wording. Choose **Use sample reply** in the review.
2. To use your approved work Copilot instead, read the preview first. It includes the PBI, assigned checks, starting points and confirmed controls. **Copy instructions** puts that text on the clipboard. You decide what to paste into Copilot. QABridge does not send it.
3. Paste the complete reply and choose **Review reply**. Use **Test case**, **Original PBI** and **Code** to compare the proposed checks with your requirements. Missing checks or unsupported steps block approval. **Manual** means a person still needs to check it, even if the script passes.
4. **Approve and save** writes a separate `case.md` and, when there are automated checks, `practice.spec.ts` under `pbi/pbi-<number>/practice-reviews/<version>/`. It does not run the test. Edited copies are kept. Reopen the same PBI and choose **Review test** to see the last valid reply for that plan.

The guide accepts structured replies, not scripts. Its practice format uses numbered scenarios and checks. Use the instructions shown in the guide, not the terminal’s `copilot-reply.json` format.

### Run a practice test

1. After approval, choose **Run & results**. Next time, use `npm start` → **Open PBI** → **Run & results**. You don’t need another Copilot reply.
2. Run all scenarios or tick just the ones you want. The right pane shows the current step, page heading and visible options. **Pause** takes effect between steps. **Resume** continues and **Stop** ends the run.
3. Select a scenario name and a step to compare what you expected with what appeared. A failed step skips the rest of that scenario. Other selected scenarios still run, each in a fresh browser session. **Manual** checks still need a person.
4. Choose **Rerun failed** or **Run again**. **Run history** keeps the results for this approved version in its local folder. A rerun does not replace earlier results.

To try a failure, select **Practice a failure** before running the sample Reports scenario. The portal hides **Corrections** for that run only. Inspect the missing option, then choose **Rerun failed** with the box cleared.

The guide runs the approved steps that generated `practice.spec.ts`, not code pasted into the guide or edited on disk. If the saved case or script changes, the guide keeps your files and asks you to review again before running.

### Check a Windows PC before testing an application

Use the project folder in Command Prompt or a terminal. No coding assistant or Azure connection is needed for these checks.

Run `npm run test:guide` to try editing, saving and reopening a sample checklist and its scenarios in Chromium. It uses a temporary folder, not your PBIs.

Run `npm run test:visit -- --headed` to check the practice visit with two visible windows. Use `npm run test:visit` to run the same workflow in the background. Use `npm run test:run` after that when you also want pause, stop, the Reports failure practice, reruns and saved history. These checks use a sample reply and run the five generated tests in a temporary project. They don’t contact Copilot.

```bash
npm run test:local
node src/cli.js 12926 --check
node src/cli.js 9000 --check
```

1. `test:local` starts a temporary example on this PC, collects controls in Chromium, uses a fixed reply and runs the generated test. It fills two sign-in fields with random test values, types **North**, clicks **Save** and checks **Saved**. It also forces a failure and checks that neither value appears in the saved files or logs. It does not use a customer app or test corporate sign-in.
2. `12926 --check` rebuilds the supplied ParaBank sample in memory. Expect 30 actions, 22 automated checks and 0 unresolved steps. It does **not** visit ParaBank. Running the real sample again opens a demo account and pays a demo bill.
3. Replace `9000` with your own PBI number. `--check` works even with `result.txt`. It reports counts, step numbers and whether the saved test matches a fresh build. It does not change files, open the browser or print the steps, addresses or typed values.

If the first two work but the third reports gaps, compare those step numbers with `handoff.md`. A missing control calls for another visit. A broad step like “Add a scenario and save it” needs individual clicks and entries. If the saved test differs, review it before using `--menu`; going back removes later files. If all three work but the app test fails, look at the first Playwright error. A successful local check does not confirm access to your app.

Use approved synthetic test data. Keep company files, real credentials and sign-in links out of shared examples. Review the handoff before giving it to an approved Copilot.

### What you start with

For a new PBI, paste the entire work item into one plain text file, such as `pbi/pbi-9000/pbi.txt`. Include what to test and how to tell it worked. No headings or special format are required. Use your own PBI number.

Existing folders and Azure DevOps imports can still use two files:

- `description.txt` — what the PBI asks for
- `acceptance-criteria.txt` — the sentences that say how you know it worked

Choose one format per folder. If both formats are present, move the unused files **outside** the PBI folder before continuing. Extra text files in the folder can be included in the Copilot handoff.

### Each time you run

```bash
node src/cli.js 123
```

Replace `123` with your PBI number. One run does the next missing step. When it finishes, run it again.

1. **Collect controls.** The command lists your reviewed checklist if the PBI still matches it. Otherwise it looks for screens in the work item. A browser opens. After each address change, wait for the terminal to report the number of controls before moving on or closing the browser. If a link opens a new tab, keep working in that tab; the visit follows it. Close every tab when you are finished. The visit collects buttons, links, fields and headings, including test ids. It does not record a test. Controls that appear without an address change can be missed. Review the handoff.
2. **Handoff.** The next run writes `handoff.md`. That file already includes the control list. Give Copilot that file only. Do not also attach `screens.json`, a trace, a video, or a screenshot. A name in square brackets, such as `[login-button]`, is the test id.
3. **Reply.** Save Copilot's answer in the same folder as `copilot-reply.json`. The command does not write this file. Name each control with the test id from the handoff, as in `Click Login [login-button]`. Use a specific test value, such as `Enter North in Region [region]`. For the browser Back button, write `Click the browser's Back button.` For a hover menu, write a Hover step first, such as `Hover over the Programs link.`, then the Click. For sign-in use the placeholders below. An expected result must be a sentence from the description or the acceptance criteria (`"source": "pbi"`), or a sentence you wrote yourself (`"source": "person"`). Do not use words you only saw on the screen.
4. **Case and test.** The next run writes `case.md` and `123.spec.ts`. Read `case.md`. That is the manual case. The test is written from your reply and the collected test ids. Each expected sentence sits above the lines that carry it out. A page address that ends in `.html` or `.htm` is checked. A heading named in that sentence is checked when it was collected. If a typed value or a control is missing, `case.md` lists the gap.
5. **Run.** The next run runs the test and writes `result.txt`.

After `result.txt` exists, another run says the folder is complete.

For a new visit, you get `case.md` but no test if a step cannot be matched, no expected result survives or nothing can be checked automatically. Read **Gaps**, correct the inputs and run again. A page that only needs a visibility check can have an empty `steps` list. A test that only opens a page cannot be run by this command.

### Sign in

Use an approved test account. Put `${QA_USER_ID}` and `${QA_PASSWORD}` in the PBI, never their values. The first browser visit is still manual. Wait for the sign-in controls to be collected before signing in. Check the collected addresses and labels for personal information before sharing the handoff.

In the guide, enter the PBI number, choose **Run values**, enter the user and password, and choose **Save**. They are stored as `QA_USER_ID_<number>` and `QA_PASSWORD_<number>` in `.env`, so the next PBI does not replace them. A run uses that PBI's pair. If it has none, the run uses the shared `QA_USER_ID` and `QA_PASSWORD`. Git ignores `.env`. Do not commit it.

Use two separate steps in `copilot-reply.json`. Replace the example field names and ids with the ones in your handoff:

```json
[
  "Enter ${QA_USER_ID} in Email [email].",
  "Enter ${QA_PASSWORD} in Password [password].",
  "Click the Sign in button."
]
```

The generator accepts only these two placeholders as complete input values. Each field must come from a single HTTPS site or a local test server. Review the sign-in site and fields in the generated test before running it.

Set the variables in the same terminal **only for the run step**. On macOS with zsh, these prompts hide both answers and keep them out of command history. Replace `777` with your PBI number:

```zsh
(
  read -rs 'QA_USER_ID?User ID: ' || exit 1
  echo
  read -rs 'QA_PASSWORD?Password: ' || exit 1
  echo
  export QA_USER_ID QA_PASSWORD
  node src/cli.js 777
)
```

The variables set inside the parentheses go away when the command finishes. A value already set this way is used instead of `.env`. A missing value stops the run before navigation. For these tests the command blocks `--screenshot`, disables video and traces, and suppresses raw Playwright output. It still reports pass or fail. While it runs you may see no step text for up to about 2 minutes. Use `--headed` to watch the browser. The test does not handle additional sign-in challenges.

### Fiori

A Fiori screen is collected the same way. Buttons, fields, switches, tabs, and search boxes are kept when the page gives them a name. That name can come from `aria-label`, `aria-labelledby`, or a `<label for>`. After the address changes, the visit waits until the busy spinner is gone, then saves the controls. It stops waiting after about 15 seconds.

The visit keeps long ids in full and skips generated ids such as `__button0` and row ids containing `__clone`. For `__xmlview1--saveBtn`, the test looks for the `--saveBtn` ending. Collect again if an older visit cut off the id.

The visit takes a snapshot after navigation. A dialog or popover opened later at the same address may be missing. `Choose` works for native dropdowns only. Smart tables and repeated row actions may require manual testing.

### Go back

```bash
node src/cli.js 123 --menu
```

Press Enter to do the next step. Type a number to go back. The command removes the later files for you. The description and the acceptance criteria stay.

The choices are: collect controls again, write the handoff again, save a new Copilot reply, build the case and test again, or run the test again. You only see the choices that apply to the step you are on.

### Save a picture of each assertion

```bash
node src/cli.js 123 --screenshot
```

Each check in the test is saved as its own picture, after that check has settled. The pictures go in a new folder under `pbi/pbi-123/runs/`. Run it again and you get another folder. This also runs when `result.txt` is already there. The spec in the PBI folder is not rewritten.

### What the result means

A passing result means the generated test finished. It does not prove the business rule. A sentence that never became a check can stay a comment, and the run can still pass. Read the page, and read `case.md` for gaps. A failing result means a step or a check did not finish. It is not, by itself, a product defect.

`session-note.txt` is optional. You can write `pass` or `fail` after you looked at the page. The later run stays the evidence.

### Look at the sample

`pbi/pbi-123` is already filled in, against https://playwright.dev/. Read the files in the order above. It is a teaching sample, not a real PBI.

### Azure DevOps, if you use it

Pull the two text files:

```bash
node src/cli.js 123 --pull <org> <project>
```

That needs `AZURE_DEVOPS_READ_PAT` in the shell. It fills `description.txt` and `acceptance-criteria.txt` only. The control list, the handoff, the reply, the case, and the test stay on your machine.

Push is a separate step, after `result.txt` exists, and it needs a plan and a suite that already exist. Ask the person who owns the Azure project before you push. The command details are in [Optional Azure DevOps](#optional-azure-devops) below.

## Run

```bash
npm install
npx playwright install chromium
node src/cli.js 123
```

`123` is the PBI number. The command creates `pbi/pbi-123` and works inside that folder. Pass the same number every time.

Install the Playwright browser once, before the first visit. `npm install` does not download it.

This project pins Playwright 1.61.1. On macOS 12, Playwright 1.62 and later cannot install Chromium.

Each run does one next step.

```bash
node src/cli.js 123 --menu
node src/cli.js 123 --screenshot
```

`--menu` lets you redo an earlier step. Press Enter to continue. Type a number to go back. The command removes the later files. The description and the acceptance criteria stay.

`--screenshot` runs the test and saves one picture for each assertion in a new folder, `pbi/pbi-123/runs/<time>/`. A picture is taken after that check has settled. This also runs when `result.txt` is already there. The saved spec is left as it is.

## What the command does

- **Collect controls.** Wait for the terminal's control count after each address change. Two controls with the same name stay separate when their test ids differ.
- **One handoff.** The next run writes `handoff.md`. That file has the PBI text and the control list. Square brackets are test ids. Give Copilot that file only.
- **A test from the reply.** The handoff shows Copilot how to write one action per step. A vague value such as “a valid username” leaves a gap. The generator can check `.html` and `.htm` addresses and named controls from the expected results. Review the automated checks; comments alone do not check anything.
- **The later run is the evidence.** A green result means that generated test finished. It does not prove the business rule. A sentence with no matching line can stay a comment, and the run can still pass.

## Folder files

| File | What it is |
| --- | --- |
| `pbi.txt` | Whole work item, in place of the two files below |
| `description.txt` or `description.html` | PBI description |
| `acceptance-criteria.txt` or `acceptance-criteria.html` | Acceptance criteria |
| `screen-plan.json` | Local checklist and optional scenario plan, not evidence of a visit |
| `screens.json` | Controls collected on the visit |
| `handoff.md` | The only file you give to Copilot |
| `copilot-reply.json` | Copilot's reply, saved by you |
| `case.md` | Manual test case, including gaps |
| `<pbi-number>.spec.ts` | Playwright test written from the reply and the collected test ids |
| `runs/<time>/` | Pictures from `--screenshot`, one file per assertion |
| `session-note.txt` | Optional pass or fail note |
| `result.txt` | Later run. This is the evidence that can be pushed |
| `push.json` | Written only after you pass `--push` |

An older folder may still contain `clicks.spec.ts`. That file is the previous click script. A new visit uses `screens.json` instead. Other `.txt` notes in the folder are copied into the handoff. The visit itself does not take a screenshot.

The command stops if `pbi.txt` is blank or if the separate format is missing either field. For a single file, check that you included the expected results yourself.

## Copilot

Give Copilot `handoff.md` only. Do not attach a trace, a video, or a snapshot. Save the reply as `copilot-reply.json`.

An expected result is kept when it is labeled `person`, or when it is labeled `pbi` and that sentence is in the PBI text. Anything taken from the screen is left as a gap.

## Optional Azure DevOps

Create each token for one organization. The steps are on Microsoft's page: [Use personal access tokens](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate?view=azure-devops). Copy the token once, paste it after the matching `export` line below, and do not commit it.

Pull one work item:

```bash
node src/cli.js 123 --pull <org> <project>
```

Set `AZURE_DEVOPS_READ_PAT` in the shell. It needs Work items (read), scope `vso.work`. It is used only for that read. A token in the environment does not pull by itself.

```bash
export AZURE_DEVOPS_READ_PAT=
```

Push after the local run, into a plan and suite you already have:

```bash
node src/cli.js 123 --push <org> <project> <plan-id> <suite-id>
```

Set `AZURE_DEVOPS_WRITE_PAT` in the shell. Creating the test case needs Work items (read and write), scope `vso.work_write`. Adding it to the suite and posting the run also need Test management (read and write), scope `vso.test_write`. This command does not create a plan or a suite.

```bash
export AZURE_DEVOPS_WRITE_PAT=
```

The read token is not used for the push. Neither token is written into the folder, the handoff, or the test.

If the suite add does not return a test point id, the push stops and does not open a run. VERIFY that your Azure DevOps project accepts a suite add without a configuration id. Some projects require one, and this command does not ask for one yet.

Do not put the tokens in the folder. Do not commit them, a `.env` file, a trace, or a click script that still contains a typed secret.

A stopped push can leave a Test Case or an in-progress run in Azure DevOps. The command does not delete those. Remove them there if you do not want them.

## What a result means

A green result means the generated test ran. It does not prove the business rule. A red result is not, by itself, a business defect. If your session note disagrees with the later run, the later run stays the evidence and the note stays in the folder.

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
