# Security Policy

## Reporting a Vulnerability

Please **do not** open public GitHub issues for security vulnerabilities. Report vulnerabilities privately via GitHub Security Advisories or email `support@aldeon.app`.

## Mobile Security Architecture

- **Credential Storage:** User refresh tokens and paired desktop device secrets (`X-SpeakOn-Device`) are stored exclusively in `expo-secure-store`.
- **Transport Boundaries:** Cleartext HTTP is restricted to loopback (`127.0.0.1` via USB `adb reverse`) and paired private RFC1918 LAN endpoints.
- **Secret Hygiene:** Enforced via `.gitignore` deny-lists and `gitleaks` CI scanning.
