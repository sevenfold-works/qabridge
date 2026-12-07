# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://www.saucedemo.com/ A locked user cannot enter the store. The password for every listed user is secret_sauce.

## Acceptance criteria

Entering locked_out_user and secret_sauce and clicking Login stays on https://www.saucedemo.com/. The login page shows the message Epic sadface: Sorry, this user has been locked out.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://www.saucedemo.com/
- button: Dismiss error [error-button]
- button: Login [login-button]
- textbox: Username [username]
- textbox: Password [password]
- heading: Accepted usernames are:
- heading: Password for all users:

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
