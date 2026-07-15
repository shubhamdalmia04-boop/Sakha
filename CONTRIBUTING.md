# Contributing to Sakha

This is a personal, single-maintainer fork of [OpenClaw](https://github.com/openclaw/openclaw),
rebuilt for one person's private, offline use. It is not run with the
processes, maintainer team, Discord, or PR infrastructure of a large open
source project — those belong to the upstream project this was forked from,
not to this repo.

## If you found this and want to contribute

- Small, focused bug fixes and doc corrections: open a PR against
  `https://github.com/<your-github-username>/sakha` with a clear description
  of the problem and the fix.
- Larger features or architecture changes: open an issue first to discuss,
  since this fork is shaped around one person's specific setup and may not
  take the same direction as a general-purpose product.
- General questions about the underlying platform (channels, plugin SDK,
  gateway architecture) are usually better asked upstream at
  [OpenClaw](https://github.com/openclaw/openclaw), since most of that
  architecture originates there, not in this fork.

## Before you PR

- Runtime: Node 22.19+ or Node 24. Package manager: pnpm (this is a pnpm
  workspace; do not `npm install` at the repo root).
- Typecheck: `node scripts/run-tsgo.mjs`
- Tests: `pnpm test <path>` (see root `AGENTS.md` for the full test/lint
  command reference inherited from upstream).
- Describe what changed and why; keep PRs focused on one thing.

## Security issues

See [SECURITY.md](SECURITY.md).
