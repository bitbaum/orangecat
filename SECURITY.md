# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| latest  | :white_check_mark: |

## Reporting a Vulnerability

If you discover a security vulnerability in this project, please report it responsibly:

1. **Do NOT** create a public GitHub issue for security vulnerabilities
2. Email the maintainer directly or use GitHub's private vulnerability reporting feature
3. Include as much detail as possible:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

## Response Timeline

- **Acknowledgment**: Within 48 hours
- **Initial Assessment**: Within 7 days
- **Resolution Target**: Within 30 days for critical issues

## Security Measures

This project implements the following security measures:

- Dependency scanning via Dependabot
- Secret scanning enabled (gitleaks in CI, custom rules in `.gitleaks.toml`)
- Code scanning (where applicable)
- Signed commits required from maintainers
- SSRF guard on user-supplied webhook URLs (`src/lib/security/ssrfGuard.ts`) — private/reserved addresses rejected at mint time and before every delivery
- The same guard on Lightning addresses, their callbacks and wallet relays a person enters (`src/lib/security/public-json.ts`, `src/lib/security/public-relay.ts`)
- A payment from a connected wallet goes through one function that first checks the invoice against the agreed amount (`src/domain/payments/sendPaymentService.ts`, `src/lib/bitcoin/bolt11-check.ts`); a test fails when another file calls the wallet's pay function
- A payment's effect is claimed in the database before the money moves, so it happens once (`src/domain/events/payoutEffects.ts`, `src/domain/payments/sendOnce.ts`)

## Disclosure Policy

- We follow coordinated disclosure
- Security patches will be released as soon as possible
- Credit will be given to reporters (unless anonymity is requested)
