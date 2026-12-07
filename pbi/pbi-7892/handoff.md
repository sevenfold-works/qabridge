# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://practicetestautomation.com/practice-test-login/ A student can log in with the username and password published on the practice login page.

## Acceptance criteria

Entering student and Password123 and clicking Submit opens https://practicetestautomation.com/logged-in-successfully/. The logged-in page shows the heading Logged In Successfully. The logged-in page shows a Log out link.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://practicetestautomation.com/practice-test-login/
- link: Press "Enter" to skip to content
- link: HOME
- link: PRACTICE
- link: COURSES
- link: AI WORKSHOP
- link: BLOG
- link: CONTACT
- link: Practice Test Automation.
- link: Privacy Policy
- button: Submit [submit]
- heading: Test login
- heading: Test case 1: Positive LogIn test
- heading: Test case 2: Negative username test
- heading: Test case 3: Negative password test

### https://practicetestautomation.com/logged-in-successfully/
- link: Press "Enter" to skip to content
- link: HOME
- link: PRACTICE
- link: COURSES
- link: AI WORKSHOP
- link: BLOG
- link: CONTACT
- link: Log out
- link: Practice Test Automation.
- link: Privacy Policy
- heading: Logged In Successfully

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
