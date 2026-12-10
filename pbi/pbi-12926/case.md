# Customer logs in, opens a savings account, pays a bill, and updates the profile

PBI: 12926

## Preconditions

The ParaBank demo at https://parabank.parasoft.com/parabank/index.htm is open. The customer qb12926a can log in with bridge12926, and the checking account has enough money to open a savings account and pay 1 dollar.

## Steps

1. Enter qb12926a in Username [username].
2. Enter bridge12926 in Password [password].
3. Click the Log In button.
4. Click the Open New Account link.
5. Choose SAVINGS [type].
6. Click the Open New Account button.
7. Click the Bill Pay link.
8. Enter City Water in Payee Name [payee.name].
9. Enter 10 Test Lane in Address [payee.address.street].
10. Enter Austin in City [payee.address.city].
11. Enter TX in State [payee.address.state].
12. Enter 78701 in Zip Code [payee.address.zipCode].
13. Enter 5125550199 in Phone # [payee.phoneNumber].
14. Enter 99999 in Account # [payee.accountNumber].
15. Enter 99999 in Verify Account # [verifyAccount].
16. Enter 1 in Amount: $ [amount].
17. Click the Send Payment button.
18. Click the Find Transactions link.
19. Enter 1 in Find by Amount [amount].
20. Click the FIND TRANSACTIONS button [findByAmount].
21. Click the Update Contact Info link.
22. Enter Quinn in First Name [customer.firstName].
23. Enter Bridge in Last Name [customer.lastName].
24. Enter 10 Test Lane in Address [customer.address.street].
25. Enter Austin in City [customer.address.city].
26. Enter TX in State [customer.address.state].
27. Enter 78701 in Zip Code [customer.address.zipCode].
28. Enter 5125550199 in Phone # [customer.phoneNumber].
29. Click the Update Profile button.
30. Click the Log Out link.

## Expected results

- Level 1. Clicking the Log In button opens /overview.htm and shows the heading Accounts Overview.
- Level 2. Clicking the Open New Account link opens /openaccount.htm and shows the heading Open New Account.
- Level 3. Clicking the Open New Account button shows the heading Account Opened!
- Level 4. Clicking the Bill Pay link opens /billpay.htm and shows the heading Bill Payment Service.
- Level 5. Clicking the Send Payment button shows the heading Bill Payment Complete.
- Level 6. Clicking the Find Transactions link opens /findtrans.htm and shows the heading Find Transactions.
- Level 7. Clicking the FIND TRANSACTIONS button shows the heading Transaction Results.
- Level 8. Clicking the Update Contact Info link opens /updateprofile.htm and shows the heading Update Profile.
- Level 9. Clicking the Update Profile button shows the heading Profile Updated.
- Level 10. Clicking the Log Out link returns to /index.htm and shows the heading Customer Login.

## Checks

None kept.

## Gaps

None.
