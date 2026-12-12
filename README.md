# qabridge

One command turns a local PBI folder into a manual test case and a Playwright test.

A manual tester starts with the [QA](#qa) section below.

Azure DevOps is optional. When you use it, this command is the only caller, and it uses the REST API.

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

### Check a Windows PC before testing an application

Use the project folder in Command Prompt or a terminal. No coding assistant or Azure connection is needed for these checks.

```bash
npm run test:local
node src/cli.js 12926 --check
node src/cli.js 9000 --check
```

1. `test:local` starts a temporary example on this PC, collects controls in Chromium, uses a fixed reply and runs the generated test. It types **North**, clicks **Save** and checks **Saved**. If this fails, note the stage that stopped. It does not use a customer app or test corporate sign-in.
2. `12926 --check` rebuilds the supplied ParaBank sample in memory. Expect 30 actions, 22 automated checks and 0 unresolved steps. It does **not** visit ParaBank. Running the real sample again opens a demo account and pays a demo bill.
3. Replace `9000` with your own PBI number. `--check` works even with `result.txt`. It reports counts, step numbers and whether the saved test matches a fresh build. It does not change files, open the browser or print the steps, addresses or typed values.

If the first two work but the third reports gaps, compare those step numbers with `handoff.md`. A missing control calls for another visit. A broad step like “Add a scenario and save it” needs individual clicks and entries. If the saved test differs, review it before using `--menu`; going back removes later files. If all three work but the app test fails, look at the first Playwright error. A successful local check does not confirm access to your app.

Use approved synthetic test data. Keep company files, real credentials and sign-in links out of shared examples. Review the handoff before giving it to an approved Copilot.

### What you start with

Two files, in `pbi/pbi-123`:

- `description.txt` — what the PBI asks for
- `acceptance-criteria.txt` — the sentences that say how you know it worked

You can type them, or pull them from Azure DevOps. If either one is missing or blank, the command stops and names the gap.

### Each time you run

```bash
node src/cli.js 123
```

Replace `123` with your PBI number. One run does the next missing step. When it finishes, run it again.

1. **Collect controls.** The command lists the screens named in the acceptance criteria. A browser opens. After each address change, wait for the terminal to report the number of controls before moving on or closing the browser. The visit collects buttons, links, fields and headings, including test ids. It does not record a test. Controls that appear without an address change can be missed. Review the handoff.
2. **Handoff.** The next run writes `handoff.md`. That file already includes the control list. Give Copilot that file only. Do not also attach `screens.json`, a trace, a video, or a screenshot. A name in square brackets, such as `[login-button]`, is the test id.
3. **Reply.** Save Copilot's answer in the same folder as `copilot-reply.json`. The command does not write this file. Name each control with the test id from the handoff, as in `Click Login [login-button]`. Put a real value in a type step, such as `Enter secret_sauce in Password [password]`. "A valid username" is not a value the command will type. An expected result must be a sentence from the description or the acceptance criteria (`"source": "pbi"`), or a sentence you wrote yourself (`"source": "person"`). Do not use words you only saw on the screen.
4. **Case and test.** The next run writes `case.md` and `123.spec.ts`. Read `case.md`. That is the manual case. The test is written from your reply and the collected test ids. Each expected sentence sits above the lines that carry it out. A page address that ends in `.html` or `.htm` is checked. A heading named in that sentence is checked when it was collected. If a typed value or a control is missing, `case.md` lists the gap.
5. **Run.** The next run runs the test and writes `result.txt`.

After `result.txt` exists, another run says the folder is complete.

For a new visit, you get `case.md` but no test if a step cannot be matched, no expected result survives or nothing can be checked automatically. Read **Gaps**, correct the inputs and run again. A page that only needs a visibility check can have an empty `steps` list. A test that only opens a page cannot be run by this command.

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
| `description.txt` or `description.html` | PBI description |
| `acceptance-criteria.txt` or `acceptance-criteria.html` | Acceptance criteria |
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

If the description or the acceptance criteria are missing or blank, the command names the gap and stops.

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
