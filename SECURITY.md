# Security Policy

## Supported Versions

Security fixes are applied to the latest [Raasta release](https://github.com/ahmz1833/raasta/releases).

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No |

## Reporting a Vulnerability

Because Raasta parses, edits, and renders MDX/Markdown and HTML in the browser, we take XSS, sanitizer bypasses, prototype pollution, and unsafe DOM handling seriously.

**Please do not report security vulnerabilities through public GitHub issues or pull requests.**

Instead, report them privately using GitHub Security Advisories:

- Open a private vulnerability report at `https://github.com/ahmz1833/raasta/security/advisories/new`.

When reporting, please include:

- A clear description of the vulnerability and its potential impact.
- Affected `@raasta/*` package(s) and version(s).
- Minimal reproduction steps or an MDX/HTML payload (a workbench repro URL or snippet if applicable).
- Any suggested mitigation or fix, if you have one.

## Response Process

- We aim to acknowledge new reports within **72 hours**.
- Once confirmed, we will work on a fix privately and coordinate a release and advisory disclosure.
- Credit will be given to the reporter in the advisory unless you prefer to remain anonymous.
