# @sakha/tokenjuice

Official Tokenjuice output compaction plugin for Sakha.

Tokenjuice compacts noisy `exec` and `bash` tool results after commands run, before the result is fed back into the active agent session. It does not rewrite commands, rerun commands, or change exit codes.

## Install

```bash
sakha plugins install @sakha/tokenjuice
```

Restart the Gateway after installing or updating the plugin.

## Enable

```bash
sakha config set plugins.entries.tokenjuice.enabled true
```

Equivalent:

```bash
sakha plugins enable tokenjuice
```

## Docs

- https://docs.sakha.ai/tools/tokenjuice

## Package

- Plugin id: `tokenjuice`
- Package: `@sakha/tokenjuice`
- Minimum Sakha host: `2026.5.28`
