---
summary: "SakhaHub CLI entry points for discovering, installing, publishing, and verifying Sakha skills and plugins."
read_when:
  - You want to use SakhaHub from the command line
  - You want to install SakhaHub skills or plugins through Sakha
  - You want to publish SakhaHub packages
title: "SakhaHub CLI"
---

# SakhaHub CLI

Sakha has two command-line entry points for SakhaHub:

- `sakha skills` and `sakha plugins` install and manage SakhaHub packages
  inside Sakha.
- The standalone `sakhahub` CLI handles publisher workflows such as login,
  publish, transfer, and sync.

## Discover and install

Use Sakha commands when you want to install or update packages for a local
Sakha agent or Gateway.

```bash
sakha skills search "calendar"
sakha skills install @owner/<slug>
sakha skills install @owner/<slug> --acknowledge-sakhahub-risk
sakha skills update @owner/<slug>
sakha skills update @owner/<slug> --acknowledge-sakhahub-risk
sakha skills verify @owner/<slug>

sakha plugins search "calendar"
sakha plugins install sakhahub:<package>
sakha plugins install sakhahub:<package> --acknowledge-sakhahub-risk
sakha plugins update <id-or-npm-spec>
```

Skill installs target the active workspace `skills/` directory by default. Add
`--global` to install into the shared managed skills directory.

Sakha checks the selected community SakhaHub skill or plugin trust state
before downloading it. Versioned community skill and plugin releases use
exact-release trust metadata; resolver-backed GitHub skills rely on SakhaHub's
install resolver to enforce scan and force-install policy before it returns a
pinned commit. Malicious or blocked community releases are refused. Risky
community releases require review and `--acknowledge-sakhahub-risk` when a
non-interactive command should continue after that review.

Official SakhaHub publishers/packages and bundled Sakha sources bypass this
release-trust prompt and security-verdict fetch during install and update.

Plugin installs use the `sakhahub:` prefix when you want SakhaHub resolution
instead of npm or another install source.

## Publish and maintain

Install the standalone SakhaHub CLI for publisher workflows:

```bash
npm i -g sakhahub
sakhahub login
```

Publish plugin packages with `sakhahub package publish`:

```bash
sakhahub package publish your-org/your-plugin --dry-run
sakhahub package publish your-org/your-plugin
sakhahub package publish your-org/your-plugin@v1.0.0
```

Publish skill folders with `sakhahub skill publish`:

```bash
sakhahub skill publish ./skills/review-helper
sakhahub skill publish ./skills/review-helper --version 1.0.0
```

When local skill scan state or package ownership needs maintenance, use the
relevant standalone command:

```bash
sakhahub sync --all
sakhahub package transfer @old-owner/package --to new-owner
```

## Related

- [`sakha skills`](/cli/skills) - local skill search, install, update, and
  verification
- [`sakha plugins`](/cli/plugins) - plugin search, install, update, and
  inspection
- [SakhaHub publishing](/sakhahub/publishing) - owner scope, release validation,
  and review flow
- [Creating skills](/tools/creating-skills) - skill authoring and publish flow
- [Building plugins](/plugins/building-plugins) - plugin package authoring
