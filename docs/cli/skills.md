---
summary: "CLI reference for `sakha skills` (search/install/update/verify/list/info/check/workshop)"
read_when:
  - You want to see which skills are available and ready to run
  - You want to search SakhaHub or install skills from SakhaHub, Git, or local directories
  - You want to verify a SakhaHub skill with SakhaHub
  - You want to debug missing binaries/env/config for skills
title: "Skills"
---

# `sakha skills`

Inspect local skills, search SakhaHub, install skills from SakhaHub/Git/local
directories, verify SakhaHub skills, and update SakhaHub-tracked installs.

Related:

- Skills system: [Skills](/tools/skills)
- Skill Workshop: [Skill Workshop](/tools/skill-workshop)
- Skills config: [Skills config](/tools/skills-config)
- SakhaHub installs: [SakhaHub](/sakhahub/cli)

## Commands

```bash
sakha skills search "calendar"
sakha skills search --limit 20 --json
sakha skills install @owner/<slug>
sakha skills install @owner/<slug> --version <version>
sakha skills install git:owner/repo
sakha skills install git:owner/repo@main
sakha skills install ./path/to/skill --as custom-name
sakha skills install @owner/<slug> --force
sakha skills install @owner/<slug> --acknowledge-sakhahub-risk
sakha skills install @owner/<slug> --agent <id>
sakha skills install @owner/<slug> --global
sakha skills update @owner/<slug>
sakha skills update @owner/<slug> --acknowledge-sakhahub-risk
sakha skills update @owner/<slug> --global
sakha skills update --all
sakha skills update --all --agent <id>
sakha skills update --all --global
sakha skills verify @owner/<slug>
sakha skills verify @owner/<slug> --version <version>
sakha skills verify @owner/<slug> --tag <tag>
sakha skills verify @owner/<slug> --card
sakha skills verify @owner/<slug> --global
sakha skills list
sakha skills list --eligible
sakha skills list --json
sakha skills list --verbose
sakha skills list --agent <id>
sakha skills info <name>
sakha skills info <name> --json
sakha skills info <name> --agent <id>
sakha skills check
sakha skills check --agent <id>
sakha skills check --json
sakha skills workshop propose-create --name "qa-check" --description "QA checklist" --proposal ./PROPOSAL.md
sakha skills workshop propose-update qa-check --proposal ./PROPOSAL.md
sakha skills workshop list
sakha skills workshop inspect <proposal-id>
sakha skills workshop revise <proposal-id> --proposal ./PROPOSAL.md
sakha skills workshop apply <proposal-id>
sakha skills workshop reject <proposal-id> --reason "Not reusable"
sakha skills workshop quarantine <proposal-id> --reason "Needs security review"
```

`search`, `update`, and `verify` use SakhaHub directly. `install @owner/<slug>`
installs a SakhaHub skill, `install git:owner/repo[@ref]` clones a Git skill, and
`install ./path` copies a local skill directory. By default, `install`, `update`,
and `verify` target the active workspace `skills/` directory; with `--global`,
they target the shared managed skills directory. `list`/`info`/`check` still
inspect the local skills visible to the current workspace and config.
Workspace-backed commands resolve the target workspace from `--agent <id>`, then
the current working directory when it is inside a configured agent workspace,
then the default agent.

Git and local directory installs expect `SKILL.md` at the source root. The
install slug comes from `SKILL.md` frontmatter `name` when it is valid, then the
source directory or repository name; use `--as <slug>` to override it. `--version`
is SakhaHub-only. Skill installs do not support npm package specs or zip/archive
paths, and `sakha skills update` updates SakhaHub-tracked installs only.

Gateway-backed skill dependency installs triggered from onboarding or Skills
settings use the separate `skills.install` request path instead.

Notes:

- `search [query...]` accepts an optional query; omit it to browse the default
  SakhaHub search feed.
- `search --limit <n>` caps returned results.
- `install git:owner/repo[@ref]` installs a Git skill. Branch refs may contain
  slashes, such as `git:owner/repo@feature/foo`.
- `install ./path/to/skill` installs a local directory whose root contains
  `SKILL.md`.
- `install --as <slug>` overrides the inferred slug for Git and local directory
  installs.
- `install --version <version>` applies only to SakhaHub skill refs.
- `install --force` overwrites an existing workspace skill folder for the same
  slug.
- Community SakhaHub skill installs and updates check trust before downloading.
  Versioned community archive releases use exact-release trust metadata.
  Resolver-backed GitHub skills rely on SakhaHub's install resolver to enforce
  scan and force-install policy before it returns a pinned commit. Malicious or
  blocked community releases are refused. Risky community releases require
  review and `--acknowledge-sakhahub-risk` when a non-interactive command should
  continue after that review. Official SakhaHub skill publishers and bundled
  Sakha skill sources bypass this release-trust prompt.
- `--global` targets the shared managed skills directory and cannot be combined
  with `--agent <id>`.
- `--agent <id>` targets one configured agent workspace and overrides current
  working directory inference.
- `update @owner/<slug>` updates a single tracked skill. Add `--global` to
  target the shared managed skills directory instead of the workspace.
- `update --all` updates tracked SakhaHub installs in the selected workspace, or
  in the shared managed skills directory when combined with `--global`.
- `verify @owner/<slug>` prints SakhaHub's `sakhahub.skill.verify.v1` JSON
  envelope by default. There is no `--json` flag because JSON is already the
  default. Bare slugs remain accepted for compatibility when the skill is
  already installed or unambiguous, but owner-qualified refs avoid publisher
  ambiguity.
- When SakhaHub returns server-resolved source provenance, verify JSON also
  includes a commit-pinned `sakha.verifiedSourceUrl`. Unavailable or
  self-declared source URLs stay only in the raw provenance envelope and are not
  promoted.
- `verify` uses `.sakhahub/origin.json` for installed SakhaHub skills, so it
  verifies the installed version against the registry it came from. `--version`
  and `--tag` override the version selector but keep that installed registry
  when origin metadata exists.
- `verify --card` prints the generated Skill Card Markdown instead of JSON. The
  command exits non-zero when SakhaHub returns `ok: false` or `decision: "fail"`;
  unsigned signatures are informational unless SakhaHub policy changes.
- Installed SakhaHub bundles can include a generated `skill-card.md`. Sakha
  treats verification as a SakhaHub server decision and does not reject an
  installed skill just because that generated card changes the bundle
  fingerprint.
- `check --agent <id>` checks the selected agent's workspace and reports which
  ready skills are actually visible to that agent's prompt or command surface.
- `list` is the default action when no subcommand is provided.
- `list`, `info`, and `check` write their rendered output to stdout. With
  `--json`, that means the machine-readable payload stays on stdout for pipes
  and scripts.

## Skill Workshop

`sakha skills workshop` manages pending skill proposals in the selected
workspace. Proposals are not active skills until applied. For proposal storage,
support-file safeguards, Gateway methods, and approval policy, see
[Skill Workshop](/tools/skill-workshop).

```bash
sakha skills workshop propose-create \
  --name "qa-check" \
  --description "Repeatable QA checklist" \
  --proposal ./PROPOSAL.md
sakha skills workshop propose-create \
  --name "qa-check" \
  --description "Repeatable QA checklist" \
  --proposal-dir ./qa-check-proposal
sakha skills workshop propose-update qa-check --proposal ./PROPOSAL.md
sakha skills workshop list
sakha skills workshop inspect <proposal-id>
sakha skills workshop revise <proposal-id> --proposal ./PROPOSAL.md
sakha skills workshop apply <proposal-id>
sakha skills workshop reject <proposal-id> --reason "Duplicate"
sakha skills workshop quarantine <proposal-id> --reason "Needs security review"
```

## Related

- [CLI reference](/cli)
- [Skills](/tools/skills)
