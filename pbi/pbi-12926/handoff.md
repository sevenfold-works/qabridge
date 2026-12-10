# Copilot handoff

Use only this file. Do not attach a trace, a video, or a snapshot.

## Description

Application URL: https://parabank.parasoft.com/parabank/index.htm ParaBank is a public demo bank. This PBI walks one customer from login through a new savings account, a bill payment, a transaction search, a profile update, and logout. The login is qb12926a and bridge12926. The new account type is SAVINGS. The bill payment is 1 dollar to City Water, 10 Test Lane, Austin, TX, 78701, phone 5125550199, account 99999. The profile name is Quinn Bridge at that same address and phone. Each run opens another savings account, which moves 100 dollars from the checking account, and pays 1 dollar. The demo account has to have enough money left.

## Acceptance criteria

Level 1. Clicking the Log In button opens /overview.htm and shows the heading Accounts Overview. Level 2. Clicking the Open New Account link opens /openaccount.htm and shows the heading Open New Account. Level 3. Clicking the Open New Account button shows the heading Account Opened! Level 4. Clicking the Bill Pay link opens /billpay.htm and shows the heading Bill Payment Service. Level 5. Clicking the Send Payment button shows the heading Bill Payment Complete. Level 6. Clicking the Find Transactions link opens /findtrans.htm and shows the heading Find Transactions. Level 7. Clicking the FIND TRANSACTIONS button shows the heading Transaction Results. Level 8. Clicking the Update Contact Info link opens /updateprofile.htm and shows the heading Update Profile. Level 9. Clicking the Update Profile button shows the heading Profile Updated. Level 10. Clicking the Log Out link returns to /index.htm and shows the heading Customer Login.

## Screens and controls

This list identifies locators. It is not a test script. Use a locator only when it appears here.

### https://parabank.parasoft.com/parabank/index.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Forgot login info?
- link: Register
- link: Withdraw Funds
- link: Transfer Funds
- link: Check Balances
- link: Make Deposits
- link: Bill Pay
- link: Account History
- link: READ MORE
- link: ParaBank Is Now Re-Opened
- link: New! Online Bill Pay
- link: New! Online Account Transfers
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- button: Log In
- textbox: Username [username]
- textbox: Password [password]
- heading: Customer Login
- heading: LATEST NEWS

### https://parabank.parasoft.com/parabank/overview.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Open New Account
- link: Accounts Overview
- link: Transfer Funds
- link: Bill Pay
- link: Find Transactions
- link: Update Contact Info
- link: Request Loan
- link: Log Out
- link: 14121
- link: 14343
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- heading: Account Services
- heading: Accounts Overview
- heading: Error!

### https://parabank.parasoft.com/parabank/openaccount.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Open New Account
- link: Accounts Overview
- link: Transfer Funds
- link: Bill Pay
- link: Find Transactions
- link: Update Contact Info
- link: Request Loan
- link: Log Out
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- button: Open New Account
- combobox: CHECKING SAVINGS [type]
- combobox: 14121 14343 [fromAccountId]
- heading: Account Services
- heading: Open New Account
- heading: Account Opened!
- heading: Error!

### https://parabank.parasoft.com/parabank/billpay.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Open New Account
- link: Accounts Overview
- link: Transfer Funds
- link: Bill Pay
- link: Find Transactions
- link: Update Contact Info
- link: Request Loan
- link: Log Out
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- button: Send Payment
- textbox: Payee Name [payee.name]
- textbox: Address [payee.address.street]
- textbox: City [payee.address.city]
- textbox: State [payee.address.state]
- textbox: Zip Code [payee.address.zipCode]
- textbox: Phone # [payee.phoneNumber]
- textbox: Account # [payee.accountNumber]
- textbox: Verify Account # [verifyAccount]
- textbox: Amount: $ [amount]
- combobox: 14343 14121 [fromAccountId]
- heading: Account Services
- heading: Bill Payment Service
- heading: Bill Payment Complete
- heading: Error!

### https://parabank.parasoft.com/parabank/findtrans.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Open New Account
- link: Accounts Overview
- link: Transfer Funds
- link: Bill Pay
- link: Find Transactions
- link: Update Contact Info
- link: Request Loan
- link: Log Out
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- button: FIND TRANSACTIONS [findById]
- button: FIND TRANSACTIONS [findByDate]
- button: FIND TRANSACTIONS [findByDateRange]
- button: FIND TRANSACTIONS [findByAmount]
- textbox: Find by Transaction ID [transactionId]
- textbox: Find by Date [transactionDate]
- textbox: Find by Date Range [fromDate]
- textbox: Find by Date Range [toDate]
- textbox: Find by Amount [amount]
- combobox: 14343 14121 [accountId]
- heading: Account Services
- heading: Find Transactions
- heading: Transaction Results
- heading: Error!

### https://parabank.parasoft.com/parabank/updateprofile.htm
- link: About Us
- link: Services
- link: Products
- link: Locations
- link: Admin Page
- link: home
- link: about
- link: contact
- link: Open New Account
- link: Accounts Overview
- link: Transfer Funds
- link: Bill Pay
- link: Find Transactions
- link: Update Contact Info
- link: Request Loan
- link: Log Out
- link: Site Map
- link: Contact Us
- link: www.parasoft.com
- button: Update Profile
- textbox: First Name [customer.firstName]
- textbox: Last Name [customer.lastName]
- textbox: Address [customer.address.street]
- textbox: City [customer.address.city]
- textbox: State [customer.address.state]
- textbox: Zip Code [customer.address.zipCode]
- textbox: Phone # [customer.phoneNumber]
- heading: Account Services
- heading: Update Profile
- heading: Profile Updated
- heading: Error!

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
