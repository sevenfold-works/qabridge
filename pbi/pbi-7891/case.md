# A person logs into the secure area

PBI: 7891

## Preconditions

The login page at https://the-internet.herokuapp.com/login is open. The page publishes the username tomsmith and the password SuperSecretPassword!.

## Steps

1. On the login page, enter tomsmith in the Username textbox.
2. Enter SuperSecretPassword! in the Password textbox.
3. Click the Login button.

## Expected results

- Entering tomsmith and SuperSecretPassword! and clicking Login opens https://the-internet.herokuapp.com/secure.
- The secure page shows the heading Secure Area.
- The secure page shows a Logout link.

## Checks

None kept.

## Gaps

- The collected controls for Username, Password, and Login have no test id, so the steps cannot name a locator.
