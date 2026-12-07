# Security Policy

## Supported versions

The code on `main` is the supported version. There are no older releases.

## Reporting a vulnerability

Do not open a public issue for a security problem. Do not put a token, a password, or the contents of a `.env` file in the report.

Use GitHub private vulnerability reporting:

https://github.com/sevenfold-works/qabridge/security/advisories/new

That page works after private vulnerability reporting is turned on for this repository. If the page is unavailable, contact the maintainer another way and still leave the token out.

There is no promised response time.

## What this project does with secrets

The Azure DevOps tokens stay in the shell. The command reads `AZURE_DEVOPS_READ_PAT` on pull and `AZURE_DEVOPS_WRITE_PAT` on push. It does not write those tokens into the PBI folder, the handoff, or the test.

Do not commit either token.
