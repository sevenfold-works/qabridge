# Writing a PBI for QABridge

Write the work item as numbered actions a tester can follow. QABridge matches those actions to the recording. It does not invent a screen it never saw.

You can still paste the work item as it is. After you create the handoff, QABridge also writes a suggested PBI from the recording, in this standard. The original work item stays in the handoff so Copilot can fill values and expected results from it. Copilot marks reusable blocks. QABridge then writes those marks into `suggested-pbi.txt` and uses them when it builds the scripts.

## What to write

1. Put the starting address on its own line.
2. Write one action per step.
3. Use the control name the screen shows: `Click the Log In button.`
4. For sign-in, use placeholders, never a real user or password:
   - `Enter ${QA_USER_ID} in Username.`
   - `Enter ${QA_PASSWORD} in Password.`
5. Write the expected result as its own sentence, using the words the screen will show.
6. Keep a common action in the same words each time. Login and logout are the usual ones.

## Example

```
Application URL: https://parabank.parasoft.com/parabank/index.htm

1. Open the application.
2. Enter ${QA_USER_ID} in Username.
3. Enter ${QA_PASSWORD} in Password.
4. Click the Log In button.
5. The heading Accounts Overview is shown.
6. Click the Transfer Funds link.
7. Enter 100 in Amount.
8. Click the Transfer button.
9. The heading Transfer Complete! is shown.
10. Click the Log Out link.
```

## Shared login and logout

If the built steps fill `${QA_USER_ID}` and `${QA_PASSWORD}` and then click Log In or Sign in, QABridge writes a shared PAD flow even without markers:

- `common/SignIn.robin` — open the sign-in page, fill the two fields, click Log In
- `pbi/pbi-<number>/<number>.robin` — set the values, then `CALL SignIn`, then the rest of this PBI

If a later PBI uses the same sign-in page and the same controls, QABridge keeps the existing `common/SignIn.robin` and only writes a new PBI flow that calls it.

Logout works the same way with `common/SignOut.robin` when a step clicks Log Out or Sign out.

If a later PBI uses a different sign-in page, QABridge writes a second shared file, such as `common/SignIn_a1b2c3d4.robin`, and leaves the first one alone.

## QABridge markers

Use these markers when you want to name a shared block, or to tell a later PBI to reuse one. The markers are case insensitive. The name can sit in angle brackets. Sign-in is only one example. Any repeated block can use the same marks.

Define a block on the first PBI:

```
[[QABridge:Define SignIn]]
1. Open the application.
2. Enter ${QA_USER_ID} in Username.
3. Enter ${QA_PASSWORD} in Password.
4. Click the Log In button.
[[QABridge:End]]
```

Reuse that block on a later PBI:

```
[[QABridge:Reuse SignIn]]
5. Click the Transfer Funds link.
```

`[[QABridge:Reusable SignIn]]` means the same as Define. `[[qabridge:reuse <signin>]]` is also accepted.

Ordinary headings such as `##End` stay ordinary. QABridge only reads the `[[QABridge:...]]` marks.

## Parameters

Anything written as `{Name}` inside a Define block is a parameter. `${QA_USER_ID}` and `${QA_PASSWORD}` stay sign-in placeholders, because they start with `$`.

```
[[QABridge:Define Transfer]]
1. Click the Transfer Funds link.
2. Enter {Amount} in Amount.
3. Choose {AccountType} in Account type.
4. Click the Transfer button.
[[QABridge:End]]
```

On a later PBI, reuse the block and give the values:

```
[[QABridge:Reuse Transfer]]
{Amount} = 250
{AccountType} = SAVINGS
[[QABridge:End]]
```

If the later PBI still has the same steps with real values, QABridge can read those values from the steps. A `{Name} = value` line wins when both are present.

The shared PAD flow uses the parameter names as variables. The PBI flow sets those variables, then calls the shared block.

## Paste into Power Automate Desktop

PAD cannot paste a call to another desktop flow until that flow already has an id. Shared parts are subflows inside the same PAD flow.

1. Create a new desktop flow.
2. If `common/SignIn.robin` exists, create a subflow named `SignIn` and paste that file into the subflow.
3. If `common/SignOut.robin` exists, do the same with a subflow named `SignOut`.
4. Paste the PBI `.robin` file into Main.
5. If a later PBI uses the same shared file, paste that same shared file again into the new PAD flow. Do not edit login by hand unless the sign-in page changed.

Each PBI is its own PAD flow. Reuse means the shared file stays the same, not that two PBIs share one running PAD window.

## What the generated PAD flow looks like

Main is meant to look like the QA team's flows:

1. Blank variables: `ExcelFilePath`, `ResultSheet`, `DataTable`, `SqlConnectionString`, `UserID`, `Password`.
2. Open SQL connections for the Excel workbook and SQL Server.
3. Read the date.
4. `SELECT * FROM` the Excel data sheet.
5. Loop each row.
6. Call `ReadTestDataIntoVariables`, then the case subflows, then `UPDATE` TestResult and DateModified on the Excel result sheet.

Every action has a comment. Browser steps use native PAD actions. A control with no id uses a PAD CSS selector such as `a[href*="/logout.htm"]` or `input[value="Log In"]`. Recapture that UI element in PAD if the selector misses. QABridge also writes `<number>.xlsx` with `DataTable` and `Results` sheets.
