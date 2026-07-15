# Security Policy

This is a personal, single-maintainer fork of [OpenClaw](https://github.com/openclaw/openclaw).
There is no dedicated security team, bug bounty program, or formal disclosure
process here — it's one person running this for their own private, offline
use.

## Reporting an issue in this fork

If you find a security issue specific to changes made in this fork (not in
the underlying OpenClaw platform), open a private security advisory on this
repository (`https://github.com/<your-github-username>/sakha/security/advisories/new`)
or contact the repo owner directly. Please include:

- What you found and why it's security-relevant.
- Steps to reproduce, or a proof of concept.
- The actual impact — which trust boundary is crossed.

## Issues in the underlying platform

Most of this project's architecture (gateway, channel plugins, agent
runtime, sandboxing) comes from upstream OpenClaw. If the issue exists in
unmodified upstream code, please report it to the
[OpenClaw project](https://github.com/openclaw/openclaw) directly, not here.

## Trust model

Like upstream OpenClaw, this is local-first agent infrastructure for a
trusted single operator. It is not designed as a shared, multi-tenant
security boundary between adversarial users on one gateway. Prompt injection
without a policy/auth/sandbox bypass, or a trusted operator using an
intentional local feature (shell access, code execution), are not security
bugs in this model.
