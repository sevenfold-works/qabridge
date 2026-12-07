# Contributing

qabridge is a local Node command. A change should still let someone clone the repo, install, and run the tests.

## Setup

Use Node 20 or newer.

```bash
npm install
npm test
```

`npm test` does not open a browser and does not need an Azure DevOps token.

To run the two sample Playwright tests, install Chromium and run the spec files:

```bash
npx playwright install chromium
npx playwright test pbi/pbi-123/123.spec.ts
npx playwright test pbi/pbi-7900/7900.spec.ts
```

Those two tests open public sites, so the machine needs a network. On macOS 12, keep the Playwright version already in `package.json`, and install Chromium only.

## Pull requests

Open a pull request against `main`. Say what changed and how you checked it. `npm test` should pass.

A contribution sent for this project is licensed under the Apache License 2.0. See [LICENSE](LICENSE).

## Leave these out

Do not commit a token, a `.env` file, a trace, a video, or a screenshot folder under `pbi/**/runs/`.

`docs/` is not part of this repository.
