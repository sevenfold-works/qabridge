# A locked user cannot log in

PBI: 7894

## Preconditions

The Swag Labs login page at https://www.saucedemo.com/ is open. The locked username is locked_out_user and the password is secret_sauce.

## Steps

1. Enter locked_out_user in the Username textbox [username].
2. Enter secret_sauce in the Password textbox [password].
3. Click the Login button [login-button].

## Expected results

- Entering locked_out_user and secret_sauce and clicking Login stays on https://www.saucedemo.com/.
- The login page shows the message Epic sadface: Sorry, this user has been locked out.

## Checks

None kept.

## Gaps

- The locked-out message is not one of the collected controls, so the step cannot check that sentence with a locator from the list.
