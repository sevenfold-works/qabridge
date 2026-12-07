# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Open the Playwright site at https://playwright.dev/ and confirm the homepage offers a way to get started.

## Acceptance criteria

The page has a link named Get started. The page has a link named Testing documentation.

## Click script

```js
import { test, expect } from '@playwright/test';

test('test', async ({ page }) => {
  await page.goto('https://playwright.dev/');
  await page.getByRole('link', { name: 'Get started' }).click();
});
```

Save the reply as copilot-reply.json in this folder. The reply is JSON:

```json
{
  "title": "",
  "preconditions": "",
  "steps": [],
  "expectedResults": [
    {
      "text": "",
      "source": "pbi"
    }
  ],
  "checks": [
    {
      "text": "",
      "source": "pbi"
    }
  ],
  "gaps": []
}
```

source is pbi or person. An expected result labeled pbi must be a sentence from the description or acceptance criteria above.
