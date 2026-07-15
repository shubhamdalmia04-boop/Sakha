# Windows Setup Runbook

Checklist for bringing up the Sakha gateway on a Windows laptop, once
calendar-windows and windows-ingest have been built. This is the real
acceptance test for that work - it could not be run live from the Mac this
was built on, so treat first-run issues (especially the calendar date filter,
see note below) as expected, not a sign the whole approach is broken.

## 1. Prerequisites

- **Node 22.19+ or Node 24**, Docker Desktop, Ollama - same baseline as the
  macOS setup (see root `CLAUDE.md` and `docs/platforms/windows.md`).
- **Outlook desktop app** installed and signed in to the account you want
  Sakha to read/write calendar and mail for. It does not need to be open in
  the foreground, but the Outlook profile must be configured (COM automation
  talks to the same mail profile the desktop app uses).
- **Ollama vision model** for photo/video captioning:
  ```powershell
  ollama pull llava:7b
  ```
- **ffmpeg** on `PATH` (needed for video ingestion's audio/frame extraction -
  same dependency the rest of Sakha's media pipeline already uses).
- **A local Whisper CLI** for video transcription, if you want video
  ingestion to work - point `tools.media.audio.models[0].command` at it (see
  step 3). If you don't have one yet, video ingestion will fail with a clear
  "no CLI model configured" error rather than crashing - everything else
  still works.

## 2. Install the gateway

Follow `docs/platforms/windows.md`'s "Native Windows CLI and Gateway"
section to get `sakha gateway install` running as a Windows service.

## 3. Enable the new plugins

Edit your Windows `sakha.json` (same file structure as the Mac's, just a
different OS-appropriate path under your user profile) and add:

```json
{
  "plugins": {
    "entries": {
      "calendar-windows": { "enabled": true },
      "windows-ingest": { "enabled": true }
    }
  },
  "channels": {
    "mail": {
      "allowFrom": ["your-own-email@example.com"]
    }
  },
  "tools": {
    "media": {
      "audio": {
        "enabled": true,
        "models": [
          {
            "type": "cli",
            "command": "C:\\path\\to\\whisper-cli.exe",
            "args": ["-m", "C:\\path\\to\\ggml-base.en.bin", "-f", "{{MediaPath}}", "-nt"]
          }
        ]
      }
    }
  }
}
```

Both new plugins already default to enabled on Windows
(`enabledByDefaultOnPlatforms: ["win32"]`) - the explicit `enabled: true`
above is just to be certain, and is required if you've set
`plugins.allow` to an explicit list elsewhere.

`channels.mail.allowFrom` is what makes mail sends to _you_ treated as safe
replies rather than third-party sends - set it to your own address(es).
Anyone else you `mail_send` to will be draft-only until you explicitly trust
the "mail" channel (`sakha jarvis-policy channel-trust set mail on`),
exactly like WhatsApp's third-party guard.

## 4. Grant the new tools to `main`

Add the new tool names to `main`'s `tools.allow` and
`tools.sandbox.tools.allow` (mirroring how every other tool has been added
in this project): `ingest_mail`, `mail_send`, `ingest_photos`,
`ingest_video`. Calendar tool names (`calendar_events`,
`calendar_add_event`) are unchanged from macOS - no new entries needed there.

## 5. Restart and test

```powershell
sakha gateway restart
```

Then, from the CLI or chat, try each in order (cheapest/most-likely-to-work
first):

1. `calendar_events` with a small `days` value - confirms Outlook COM
   automation works at all before testing the trickier date-range filter.
2. `calendar_add_event` - confirms write access.
3. `ingest_photos` - no Outlook dependency, should be the most reliable of
   the three ingestion jobs. Check `%USERPROFILE%\.sakha\memory-ingest\photos\`
   for a new dated `.md` file.
4. `ingest_mail` - confirms Outlook inbox read access.
5. `ingest_video` - only if you configured a Whisper CLI in step 3.
6. `mail_send` to your own address - confirms the outbound path works and
   that owner-detection via `channels.mail.allowFrom` is correct (should NOT
   be blocked). Then try sending to an address _not_ in `allowFrom` - it
   should come back as draft-only/blocked rather than actually sending,
   confirming the guard is live.

## Known first-run risk: calendar date filtering

`list-events.ps1` filters Outlook's `Items.Restrict()` using a date string
formatted with `.ToString("g")` (locale-dependent short format) - the
standard, documented pattern for this kind of query, but the one place most
likely to need adjustment if your Windows locale's date format doesn't
parse the way `Restrict` expects. **Symptom if this is wrong:** `calendar_events`
returns `{ok: true, data: []}` (empty, not an error) even when you know
events exist in the requested window. If you hit this, the fix is in
`extensions/calendar-windows/scripts/list-events.ps1` - either explicit
`Get-Culture`-aware formatting, or switching from `Restrict()` to manual
enumeration with a plain .NET `DateTime` comparison per item.

## What's still macOS-only

`calendar-macos` and `photos-macos` remain macOS-only (they automate
Calendar.app/Photos.app via JXA, which has no Windows equivalent) - they
stay inactive on Windows automatically via manifest platform-gating, no
action needed. Camera/Home Assistant integration is deferred everywhere
(hardware/network blocker, not a platform one - see project notes).
