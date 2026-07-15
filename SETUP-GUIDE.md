# Setting Up Sakha on a New Computer

This guide is written for someone who is **not a developer**. It explains, in
plain language, everything needed to get Sakha running on a Windows laptop,
another Mac, or any other computer.

> **Read this first, honestly:**
> Sakha is not an app you download from a website or app store. It's a private
> copy of code that lives only on this Mac right now — it was never published
> anywhere public. To run it on another computer, you physically copy this
> whole folder over (USB drive, external hard disk, AirDrop, a shared cloud
> folder — whatever's easiest) and then follow the steps below on that
> computer.
>
> Everything in this guide has been **fully tested and confirmed working on
> Mac**. The Windows-specific pieces (calendar, mail, photos, video via
> Outlook) were **built and checked for obvious mistakes, but never actually
> run on a real Windows PC** — there wasn't one available to test on. If
> you're the first to try it on Windows, go in expecting to hit a few rough
> edges, and treat anything under "Windows-only features" below as "should
> work" rather than "guaranteed to work."

---

## 1. What Sakha actually is

Sakha is a personal AI assistant that runs entirely on your own computer. It
does **not** send your conversations, calendar, photos, or messages to any
company's cloud servers. The "brain" (the AI model) runs locally using a free
program called Ollama. Voice transcription and text-to-speech also run
locally. The only things that ever leave your computer are things you
explicitly connect it to — like your own WhatsApp account, if you choose to
pair it.

---

## 2. What you need before you start

Think of these as ingredients — install them all before touching Sakha
itself. All of them are free.

| What                                 | Why you need it                                             | Where to get it                                                                      |
| ------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Windows 10/11 or macOS**           | The computer Sakha will run on                              | —                                                                                    |
| **Node.js** (version 22.19 or newer) | Sakha itself is written in this                             | [nodejs.org](https://nodejs.org) — download the "LTS" installer for your OS          |
| **pnpm**                             | Installs Sakha's building-block pieces                      | Install after Node.js (see step 3.2 below)                                           |
| **Ollama**                           | Runs the AI model locally, for free, with no account needed | [ollama.com](https://ollama.com) — download and install                              |
| **Docker Desktop**                   | Keeps the AI sandboxed and safe when it runs code           | [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop) |

On Windows, you'll also want **Microsoft Outlook** installed and signed into
your email account, if you want calendar/mail features — see the
Windows-specific section near the end.

---

## 3. Installing everything

### 3.1 Get the Sakha folder onto the new computer

Copy the entire project folder (the one this file is sitting in) onto the new
computer, anywhere convenient — for example `Documents\Sakha` on Windows or
`~/Sakha` on Mac. A USB drive or a shared cloud folder (Dropbox, Google
Drive, OneDrive) both work fine for this.

### 3.2 Install Node.js and pnpm

1. Install Node.js from [nodejs.org](https://nodejs.org) (pick the LTS
   version). This also installs a program called `npm`.
2. Open a terminal:
   - **Windows:** press the Start key, type `PowerShell`, open it.
   - **Mac:** open the **Terminal** app (search for it with Spotlight,
     Cmd+Space).
3. Type this and press Enter:
   ```
   npm install -g pnpm
   ```

### 3.3 Install Ollama and download the AI models

1. Install Ollama from [ollama.com](https://ollama.com) and let it finish
   setting up (it runs quietly in the background afterward).
2. In your terminal, download the models Sakha uses. This can take a while
   depending on your internet speed — these are multi-gigabyte downloads,
   but it's a one-time thing:
   ```
   ollama pull qwen2.5:7b
   ollama pull qwen2.5:3b
   ollama pull llava:7b
   ollama pull qwen3-embedding:0.6b
   ```
   (`qwen2.5:7b` is the main thinking model, `qwen2.5:3b` is a faster/lighter
   one used for quick background tasks, `llava:7b` lets Sakha understand
   photos, and `qwen3-embedding:0.6b` powers its memory/search.)

### 3.4 Install Docker Desktop

Install it from the link in the table above, open it once, and leave it
running in the background. Sakha uses it to run any code the AI writes
inside a locked-down sandbox, so a mistake (by the AI or by you) can't affect
the rest of your computer.

### 3.5 Build Sakha

Back in your terminal, navigate into the folder you copied (adjust the path
to wherever you put it):

**Windows (PowerShell):**

```powershell
cd Documents\Sakha\openclaw
pnpm install
pnpm build
```

**Mac (Terminal):**

```bash
cd ~/Sakha/openclaw
pnpm install
pnpm build
```

`pnpm install` downloads all the smaller building-block pieces Sakha needs
(this can take several minutes the first time). `pnpm build` compiles
everything into a ready-to-run form. Both only need to be done once, unless
the code itself changes later.

---

## 4. First-time setup

Still in the same terminal, in the same folder, run:

```
node sakha.mjs onboard
```

This starts a guided, question-and-answer setup wizard. It will ask you
things like:

- **Which AI model to use** — choose Ollama, and pick `qwen2.5:7b` as the
  main model.
- **Where your workspace/data should live** — the default is fine unless you
  have a specific reason to change it.
- **Which chat channels to connect** — you can add WhatsApp here or skip it
  and add it later (see below).

If a question doesn't make sense to you, the default answer is almost always
the safe choice.

### Connecting WhatsApp (optional but recommended)

This lets you talk to Sakha through WhatsApp, from your phone or anywhere.

```
node sakha.mjs channels add --channel whatsapp
```

A QR code will appear in your terminal. Open WhatsApp on your phone, go to
**Settings → Linked Devices → Link a Device**, and scan it. That's it —
Sakha can now read and reply to WhatsApp messages, according to whatever
rules you've set up for it.

---

## 5. Running Sakha day-to-day

Every time you want Sakha running, open a terminal, go into the project
folder, and run:

```
node sakha.mjs gateway run --port 18789
```

Leave that terminal window open — that's Sakha actively running. Closing the
window (or pressing Ctrl+C inside it) stops Sakha.

To check whether it's healthy at any time, open a **second** terminal window
(leave the first one running) and type:

```
node sakha.mjs doctor
```

This checks everything and tells you in plain terms if anything needs
attention.

> **Mac-specific note:** if you want Sakha's Calendar or Photos features to
> work, the `gateway run` command above must be started from the macOS
> **Terminal app** itself — not from an automated script, not from VS Code's
> built-in terminal, not from Claude Code. This is a quirk of how macOS
> grants permission to control other apps; it's a one-time thing to remember,
> not a repeated step.

---

## 6. Windows-only features (built, but not yet field-tested)

If you're setting Sakha up on Windows, these features are available in
addition to everything else, and don't exist on Mac:

- **Calendar** — reads and creates events using Outlook, entirely through
  the Outlook app already installed on your PC. No Microsoft account
  sign-in to any cloud service is needed beyond having Outlook itself signed
  in and working normally.
- **Mail** — Sakha can read and, with your explicit permission for each
  message, send email through Outlook.
- **Photo and video folder scanning** — Sakha can look through your
  `Pictures` and `Videos` folders and build a searchable memory of what's in
  them (used so you can later ask things like "when did I last see that
  document?").

For all of these, just have **Outlook installed and signed in** before
starting Sakha — no extra setup step is required beyond that. If something
doesn't work as expected, that's exactly the kind of Windows rough edge
mentioned at the top of this guide — note down the exact error message, since
that's the most useful thing for fixing it.

---

## 7. Voice features (optional, needs manual setup)

Everything in this guide so far — chat, calendar, WhatsApp, memory — works
with just Ollama, no extra steps. **Voice features are different**: talking
to Sakha out loud, having it speak replies back, wake-word detection, and
live meeting transcription/translation all need two additional local
programs installed and pointed at by hand. There's no automated installer
for this part yet, and Sakha won't try to guess where these are installed —
if you skip this section, Sakha still works fine, it just stays text-only.

You need two things:

1. **Whisper** (turns speech into text). On Mac, this was installed with:

   ```bash
   brew install whisper-cpp
   ```

   You'll also need a Whisper model file (a `.bin` file) — see the
   [whisper.cpp project](https://github.com/ggml-org/whisper.cpp) for
   download instructions; the `base.en` model is a reasonable starting size.

2. **Piper** (turns text into speech). On Mac, this was installed into its
   own Python environment:
   ```bash
   python3 -m venv ~/.sakha/jarvis/venvs/piper
   ~/.sakha/jarvis/venvs/piper/bin/pip install piper-tts
   ```
   You'll also need a Piper voice file (an `.onnx` model plus its matching
   `.json` config) — see the
   [Piper project](https://github.com/OHF-Voice/piper1-gpl) for available
   voices and download instructions.

Once both are installed, tell Sakha where to find them — there's no wizard
step for this, you edit the config directly:

```bash
node sakha.mjs configure --section model
```

Or edit `~/.sakha/sakha.json` directly and add the full paths to both
programs under `tools.media.audio.models`, `talk.providers.tts-local-cli`,
and `messages.tts.providers.tts-local-cli` — see
[docs/plugins/reference/tts-local-cli.md](docs/plugins/reference/tts-local-cli.md)
for the exact fields, or run `node sakha.mjs config schema` to see the full
field list Sakha actually validates against.

This part is genuinely fiddly right now. If you don't need voice, skip it
entirely — nothing else in Sakha depends on it.

---

## 8. Two features that need the cloud (everything else is fully local)

Almost everything in Sakha — chat, calendar, WhatsApp, memory, meeting
recording and summaries — runs entirely on your own computer with no
internet dependency beyond the one-time setup downloads. Two specific
features are the exception, because the local AI on typical home hardware is
too slow for them to work in real time:

- **Live meeting translation** (the "start listening" mid-meeting feature)
  translates speech to English fast enough to speak back during a live
  conversation. Local models took 2+ minutes per response in testing — too
  slow to be useful mid-conversation — so this specific feature uses OpenAI
  instead.
- **Realtime Talk** (live back-and-forth voice conversation, phone-call
  style) has no local/offline option available at all in the underlying
  platform, so it also uses OpenAI.

Both are **optional** — Sakha works fully offline without ever touching
either of them. If you want to use them, you'll need an OpenAI API key
configured (`node sakha.mjs configure --section model`). If you try to use
either feature without a key configured, you'll get a clear error message
telling you that, not a silent failure or a hang.

## 9. Your privacy and safety, in plain terms

- **Nothing leaves your computer** except the specific things you connect
  (like WhatsApp, if you choose to) and the two optional cloud features
  above, only if you turn them on.
- **The AI cannot run wild** — every powerful action (sending a message to
  someone who isn't you, running code, touching sensitive files) goes
  through a permission system first, and code execution happens inside the
  Docker sandbox, isolated from the rest of your computer.
- **There's a kill switch.** If you ever want to immediately stop Sakha from
  doing anything at all, you can run:
  ```
  node sakha.mjs jarvis-policy lockdown on
  ```
  and reverse it later with:
  ```
  node sakha.mjs jarvis-policy lockdown off
  ```
  This instantly blocks every action, even ones already in progress. You can
  check whether it's currently engaged with
  `node sakha.mjs jarvis-policy lockdown status`.

---

## 10. If something goes wrong

1. Run `node sakha.mjs doctor` first — it catches and often auto-fixes the
   most common problems.
2. Check that Ollama and Docker Desktop are both actually running (look for
   their icons in your system tray / menu bar).
3. Write down the **exact** error message you see — the exact wording
   matters a lot for figuring out what went wrong.

This guide covers getting Sakha running. It does not cover every advanced
feature — those are things to explore once the basics are working.
