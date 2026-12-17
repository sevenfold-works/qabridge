# QABridge: from a work item to a repeatable browser test

The tester describes what should happen, points out the right screens and approves the checks. On the next visit they open the saved test and choose **Run again**. They should not have to repeat the Copilot step, edit a script or understand Node.js.

The guide accepts one work item, suggests screens and offers optional scenario planning. Every PBI can confirm screens in a browser window, hand off to Copilot, review the reply and run approved tests. The local Staff portal stays available as an offline practice path. Real sites open in a live Chromium window; confirmed pages also write `screens.json` for the terminal workflow. Windows install policy and work Copilot sharing still need organizational approval before pilot use. The [README](README.md) explains what works today.

The original clickable examples are saved locally in `docs/qabridge-wireframes.html` where available. That file is outside Git. It uses sample data and does not contact a website or run tests.

## Record & Interpret experiment

Recording is the first choice on supported PBIs. A saved journey appears before the option to record again. The checklist is a separate, optional workflow; opening a recording does not mark any checklist items confirmed. Other targets still use the original checklist and terminal flows.

The first live target is the public ParaBank demo. `record-target.js` selects a known site from the PBI; the guide checks the saved PBI again and requires explicit permission before opening ParaBank. `parabank.js` defines the permitted routes, public labels and content region. Additional labels parsed from requirements are off by default. The tester must review the exact list before allowing those names into the demo browser. This does not permit new destinations. ParaBank produces a manual case only. The automation flow below remains specific to the offline portal.

`live-review.js` links clicks to results by tab. Unknown clicks keep their role without the label. A delayed heading can complete an unresolved state on the same page. Another action, a recording gap, pause or closing the tab ends that association. Missing evidence and ambiguous controls are not reported as observed differences. Rules recognize simple link, button and menu item actions with expected headings, not arbitrary prose. Reviewer references supplement evidence without changing the match. The original manual case format remains readable; editing references starts a separate preview and saving keeps the previous case file.

- `recorder.js` observes an isolated practice context. Document-start listeners capture actions before navigation, and the browser's navigation history distinguishes Back and Forward. Only approved synthetic labels, content and data references can leave a page. No video or continuous screenshots.
- `interpret.js` keeps the ordered visits and links actions to the screens that followed them. Local rules propose checks from the PBI, never from the observed option count. Unclear requirements stay manual. Unsupported transitions block replay. A known conflict does not: the tester can approve a requirement-based test that should fail.
- `record-pane.js` shows the evidence, check assignments, case and optional code preview. Optional handoff suggestions can only reference existing requirements and visits. A person reviews changes and approves a version.
- `store.js` saves the reviewed journey only on approval. `review.js` emits the Playwright file, while `runner.js` executes the corresponding operations. The experiment checks both paths. The saved approval must match the PBI and generated files before rerun.

Why capture state as well as clicks? The same clicks reach Reports whether or not Corrections appears. A list of actions alone cannot distinguish those outcomes. Playwright Codegen is useful for locators; Chrome Recorder exports structured actions. Neither an action export nor a successful replay establishes what the PBI requires. The trial uses public Playwright APIs and the existing browser instead of importing executable scripts, requiring DevTools or processing traces.

Before considering wider use, have testers try both paths in alternating order. Measure time from paste to approval, time exploring, corrections, missed visits, missed checks and repeat failures. Keep the same work item, route and defect for both. Scripted timings do not answer whether this is easier for a person. Real applications, managed-device policy, enterprise AI sharing and data retention require separate approval.

### First scripted comparison

Run `npm run test:record -- --compare --repeat` on this branch. The same headless Chromium session design was used for both paths, starting the timer once the portal was ready and stopping after sign-out (including the last confirmation). Setup, interpretation and review time were excluded.

- Guided: 8 confirmations, 6.740 seconds, 3,034 bytes of handoff text.
- Recorded: 12 of 12 expected visits in order, no confirmations, 1.001 seconds, 2,316 bytes.
- Recorded with Corrections absent: 12 of 12 visits, no confirmations, 0.884 seconds, 2,301 bytes. Review flagged the discrepancy. Both recordings generated identical Playwright code.

The exported test passed 10 consecutive clean runs without locator changes and failed on Corrections against the modified fixture. The guide also reopened the approved test, detected the defect and reran successfully after restoring the option. The Training details remained manual. No external model was called; the reply-import test used synthetic data. No human time, human correction rate or enterprise AI cost was measured.

## Who we are designing for

A manual tester uses a managed Windows laptop. Some testers know Power Automate Desktop. Some want to learn Playwright. Neither background is required. Keep the manual case and ordinary Playwright TypeScript files accessible. Opening code is a choice, not a step in the workflow.

After checkout, run `npm install` and `npx playwright install chromium` once. The daily command is `npm start`. It opens the local guide in Chromium without a new desktop installer. The existing command line stays available.

## What stays in place

The header identifies the work item and the current step. The left third tells the tester what to do, collects input and shows progress. The right side previews what will happen, displays the browser or explains a result. Keep one main action visible. Use the same layout for a first run and a return visit.

Use a light or dark background, subtle dividers, a muted left pane, teal for the current choice and clear words alongside status icons. Use Windows system fonts. On narrow screens stack the guide above the work area. Support keyboard navigation and label all controls. Real ADEConnect-style sites block iframes, so Confirm uses a second Chromium window beside the guide. Keep that one window open for the whole checklist; do not close and reopen for each screen.

## The everyday path

1. **Paste PBI.** Enter the number and paste the whole work item into one field. No required headings. Keep the original wording. Use local rules to suggest screens from links, page names and navigation instructions. Let the tester add, rename, remove and reorder suggestions. If a screen is unclear, ask for it instead of inventing an address.
2. **Confirm screens.** Pick the target on the left. Navigate freely on the right, correct the address, go back, go forward or refresh. Show what matched, such as the site and heading. The tester chooses **Confirm screen**, **Not this screen** or **Skip for now**. A mismatch must not count as confirmation. A skipped screen stays open for review. Allow a new capture for menus and dialogs at the same address. Keep the confirmed screen and its controls, not a recording of clicks or typed values.
3. **Review.** Preview exactly what the tester would copy into an approved work Copilot. The tester copies the instructions, pastes the answer back and reviews the manual case. Offer **Test case**, **Original PBI** and **Code** views. Keep file formats out of the guided path. If the reply is incomplete, identify which step needs attention. Show which requirements are automated, manual or unresolved. Copilot may suggest additions, but the tester decides. Require approval before execution.
4. **Run.** Show the current step on the left and live progress on the right. Offer pause, resume and stop. Afterward, selecting a step shows the expected result, what actually happened and what to check next. Distinguish passed, failed, stopped and not run. A failure is not automatically a product defect. Keep previous runs available. Support **Run again**, **Run selected**, **Run all** and **Rerun failed** as applicable.

## Optional step: Organize scenarios

Insert this between Paste and Confirm, renumbering the remaining steps only when needed. Offer it for separate goals, roles, conditions or alternative outcomes. The tester can also open it manually. **Keep one test** must always be available. Do not require a separate AI request or a change to the original work item.

- Left: suggested scenarios, names, order and number of checks. Add a scenario or select one to edit.
- Right: rename, split, merge, reorder and assign checks. A check may belong to several scenarios. Merge without duplicating it. Reordering must not change the original PBI or which check belongs to which scenario.
- Show unassigned checks and empty scenarios. Preserve the draft, but resolve these gaps before continuing with separate scenarios. Switching to one test and back must preserve the split.
- Each scenario has its own setup, actions, expected outcomes and result. A return-navigation check needs setup that opens the application first. A sign-out check starts signed in. Never depend on a previous scenario having passed.
- Confirm a shared screen once for the same site, role and page state. Reuse its description, not credentials or a signed-in session. If a role sees different controls, keep that version separate.

## What the tool must not confuse

- A **requirement** says what should happen. Expected results come from the PBI or an explicit tester decision, not from a heading the browser happened to show.
- A **confirmed screen** says where to perform a step. It is not a passed test.
- An **assigned check** has a scenario. It is not automated until the script actually tests it. A comment does not count.
- A **run result** says what happened in that run, for that version. A pass must not hide manual or untested requirements.

Save work locally as the tester goes. Reopen where they stopped. If the requirement, screen or approved steps change, mark affected scenarios for review. Keep unrelated work and previous results. Show differences before replacing an edited script; never silently discard custom code.

## Boundaries

Screen suggestions, scenario grouping and saved-test reruns should work without AI. Copying to Microsoft 365 Copilot is a separate, networked action. Nothing goes to Copilot or Azure DevOps automatically. Do not call the workflow air-gapped. Use approved test data, never real credentials in a work item or handoff. Keep login values in the test runner's environment. No screenshots, traces, videos or raw runner output for credential tests.

Before a Windows pilot on customer sites, verify installation policy, approved sign-in sites, Copilot sharing rules and local storage policy with the organization. The guide can open real sites locally; that does not by itself establish organizational approval. Automatic conversion to or from Power Automate Desktop is outside the first release.

## Build order and checks for each milestone

1. **One work item.** Accept plain `pbi.txt` without changing existing two-file folders. Use the same source for prompts, screen suggestions, expected results and offline checks. Test both formats and conflicting inputs.
2. **First working UI.** Launch locally with `npm start`. Paste a synthetic PBI, edit the draft screen list, close and resume. Verify on Windows without an external site or Copilot. Do not use the hard-coded wireframe data as the application engine.
3. **Scenario planning.** Store stable references for checks, scenarios and shared screens. Test splitting, merging, switching modes, incomplete coverage and independent setup. Keep the single-test path short.
4. **Live confirmation.** Try an approved local site first. Verify a wrong destination, a corrected URL, Back, same-address dialogs, skipped screens, reconfirmation and shared screens. Test two real browser windows before relying on an embedded page.
5. **Review and generation.** Validate the reply as data, show gaps, protect edited code and generate independent tests. Add browser Back and checks for modern URLs and page text before claiming the example journey is automated.
6. **Execution and pilot.** Local practice covers pass, induced failure, stop, selected reruns and history. Real PBIs use the same Confirm → Review → Run path with a live browser for confirmation. Next: have a manual tester repeat a saved test without help or a second Copilot exchange. Compare setup effort, repeat-run time and missed checks with their current workflow.

### Reference exercise

Use a sample portal with sign-in, three application links and sign-out. Try one continuous test, then five independent scenarios: sign-in, each application, and sign-out. Assign nine checks across nine distinct screens. Confirm the shared Applications list once. Deliberately omit a menu option in the third application. The result should name the missing option and distinguish any remaining unexecuted checks from failures. In separate scenarios, sign-out must still be runnable on its own.

## Parked: test data setup and cleanup

Revisit once the base flow is done. Today testers use Power Automate Desktop to read test data from Excel, reset SQL Server tables before a test and clean up with SQL scripts after it.

Options, simplest first:

1. The test case names the setup and cleanup scripts and the Excel sheet. The tester runs them as today.
2. The script reads its values from the tester's Excel file. This also removes the "typed values become gaps" limit.
3. QABridge runs the existing setup script before the test and the cleanup script after it. This changes a database, so it needs a test-environment-only guard and explicit approval before it is built.

Open question: how the PAD flows call SQL (stored procedures, script files or direct queries).
