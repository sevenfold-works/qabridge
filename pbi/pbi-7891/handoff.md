# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://the-internet.herokuapp.com/login A person can log into the secure area with the username and password published on the login page.

## Acceptance criteria

Entering tomsmith and SuperSecretPassword! and clicking Login opens https://the-internet.herokuapp.com/secure. The secure page shows the heading Secure Area. The secure page shows a Logout link.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://the-internet.herokuapp.com/login
- link: Skip to content
- link: The Internet: home
- link: Elemental Selenium
- link: Sauce Labs
- button: Login
- heading: Login Page
- heading: This is where you can log into the secure area. Enter tomsmith for the username

### https://the-internet.herokuapp.com/secure
- link: Skip to content
- link: The Internet: home
- link: Close
- link: Logout
- link: Elemental Selenium
- link: Sauce Labs
- heading: Secure Area
- heading: Welcome to the Secure Area. When you are done click logout below.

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
