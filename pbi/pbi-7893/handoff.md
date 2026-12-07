# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://blazedemo.com/ A traveler can search for a flight from Paris to London.

## Acceptance criteria

Choosing departure city Paris and destination city London and finding flights opens https://blazedemo.com/reserve.php. The reserve page shows the heading Flights from Paris to London:.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://blazedemo.com/
- link: Travel The World
- link: home
- link: destination of the week! The Beach!
- button: Find Flights
- combobox: Paris Philadelphia Boston Portland San Diego Mexico City São Paolo
- combobox: Buenos Aires Rome London Berlin New York Dublin Cairo
- heading: Welcome to the Simple Travel Agency!
- heading: Choose your departure city:
- heading: Choose your destination city:

### https://blazedemo.com/reserve.php
- link: Travel The World
- link: home
- button: Choose This Flight
- heading: Flights from Paris to London:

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
