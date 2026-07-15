---
summary: "Generated inventory of Sakha plugins shipped in core, published externally, or kept source-only"
read_when:
  - You are deciding whether a plugin ships in the core npm package or installs separately
  - You are updating bundled plugin package metadata or release automation
  - You need the canonical internal vs external plugin list
title: "Plugin inventory"
---

# Plugin inventory

This page is generated from `extensions/*/package.json`, `sakha.plugin.json`,
and the root npm package `files` exclusions. Regenerate it with:

```bash
pnpm plugins:inventory:gen
```

## Definitions

- **Core npm package:** built into the `sakha` npm package and available without a separate plugin install.
- **Official external package:** Sakha-maintained plugin omitted from the core npm package, kept in this official inventory, and installed on demand through SakhaHub and/or npm.
- **Source checkout only:** repo-local plugin omitted from published npm artifacts and not advertised as an installable package.

Source checkouts are different from npm installs: after `pnpm install`, bundled
plugins load from `extensions/<id>` so local edits and package-local workspace
dependencies are available.

## Install a plugin

Use the install route in each entry to decide whether install is needed. Plugins
that say `included in Sakha` are already present in the core package.
Official external packages need one install, then a Gateway restart.

For example, Discord is an official external package:

```bash
sakha plugins install @sakha/discord
sakha gateway restart
sakha plugins inspect discord --runtime --json
```

During the launch cutover, ordinary bare package specs still install from npm.
Use `sakhahub:@sakha/discord` or `npm:@sakha/discord` when you need an
explicit source. After install, follow the plugin's setup doc, such as
[Discord](/channels/discord), to add credentials and channel config. See
[Manage plugins](/plugins/manage-plugins) for update, uninstall, and publishing
commands.

Each entry lists the package, distribution route, and description.

## Core npm package

60 plugins

- **[admin-http-rpc](/plugins/reference/admin-http-rpc)** (`@sakha/admin-http-rpc`) - included in Sakha. Sakha admin HTTP RPC endpoint.

- **[alibaba](/plugins/reference/alibaba)** (`@sakha/alibaba-provider`) - included in Sakha. Adds video generation provider support.

- **[anthropic](/plugins/reference/anthropic)** (`@sakha/anthropic-provider`) - included in Sakha. Adds Anthropic model provider support to Sakha.

- **[azure-speech](/plugins/reference/azure-speech)** (`@sakha/azure-speech`) - included in Sakha. Azure AI Speech text-to-speech (MP3, native Ogg/Opus voice notes, PCM telephony).

- **[bonjour](/plugins/reference/bonjour)** (`@sakha/bonjour`) - included in Sakha. Advertise the local Sakha gateway over Bonjour/mDNS.

- **[browser](/plugins/reference/browser)** (`@sakha/browser-plugin`) - included in Sakha. Adds agent-callable tools.

- **[byteplus](/plugins/reference/byteplus)** (`@sakha/byteplus-provider`) - included in Sakha. Adds BytePlus, BytePlus Plan model provider support to Sakha.

- **[canvas](/plugins/reference/canvas)** (`@sakha/canvas-plugin`) - included in Sakha. Experimental Canvas control and A2UI rendering surfaces for paired nodes.

- **[sakharouter](/plugins/reference/sakharouter)** (`@sakha/sakharouter`) - included in Sakha. Adds SakhaRouter model provider support to Sakha.

- **[codex-supervisor](/plugins/reference/codex-supervisor)** (`@sakha/codex-supervisor`) - included in Sakha. Supervise Codex app-server sessions from Sakha.

- **[cohere](/plugins/reference/cohere)** (`@sakha/cohere-provider`) - included in Sakha; npm; SakhaHub: `sakhahub:@sakha/cohere-provider`. Sakha Cohere provider plugin.

- **[comfy](/plugins/reference/comfy)** (`@sakha/comfy-provider`) - included in Sakha. Adds ComfyUI model provider support to Sakha.

- **[copilot-proxy](/plugins/reference/copilot-proxy)** (`@sakha/copilot-proxy`) - included in Sakha. Adds Copilot Proxy model provider support to Sakha.

- **[deepgram](/plugins/reference/deepgram)** (`@sakha/deepgram-provider`) - included in Sakha. Adds media understanding provider support. Adds realtime transcription provider support.

- **[document-extract](/plugins/reference/document-extract)** (`@sakha/document-extract-plugin`) - included in Sakha. Extract text and fallback page images from local document attachments.

- **[duckduckgo](/plugins/reference/duckduckgo)** (`@sakha/duckduckgo-plugin`) - included in Sakha. Adds web search provider support.

- **[elevenlabs](/plugins/reference/elevenlabs)** (`@sakha/elevenlabs-speech`) - included in Sakha. Adds media understanding provider support. Adds realtime transcription provider support. Adds text-to-speech provider support.

- **[fal](/plugins/reference/fal)** (`@sakha/fal-provider`) - included in Sakha. Adds fal model provider support to Sakha.

- **[file-transfer](/plugins/reference/file-transfer)** (`@sakha/file-transfer`) - included in Sakha. Fetch, list, and write files on paired nodes via dedicated node commands. Bypasses bash stdout truncation by using base64 over node.invoke for binaries up to 16 MB.

- **[github-copilot](/plugins/reference/github-copilot)** (`@sakha/github-copilot-provider`) - included in Sakha. Adds GitHub Copilot model provider support to Sakha.

- **[google](/plugins/reference/google)** (`@sakha/google-plugin`) - included in Sakha. Adds Google, Google Gemini CLI, Google Vertex model provider support to Sakha.

- **[huggingface](/plugins/reference/huggingface)** (`@sakha/huggingface-provider`) - included in Sakha. Adds Hugging Face model provider support to Sakha.

- **[imessage](/plugins/reference/imessage)** (`@sakha/imessage`) - included in Sakha. Adds the iMessage channel surface for sending and receiving Sakha messages.

- **[litellm](/plugins/reference/litellm)** (`@sakha/litellm-provider`) - included in Sakha. Adds LiteLLM model provider support to Sakha.

- **[llm-task](/plugins/reference/llm-task)** (`@sakha/llm-task`) - included in Sakha. Generic JSON-only LLM tool for structured tasks callable from workflows.

- **[lmstudio](/plugins/reference/lmstudio)** (`@sakha/lmstudio-provider`) - included in Sakha. Adds LM Studio model provider support to Sakha.

- **[memory-core](/plugins/reference/memory-core)** (`@sakha/memory-core`) - included in Sakha. Adds agent-callable tools.

- **[memory-wiki](/plugins/reference/memory-wiki)** (`@sakha/memory-wiki`) - included in Sakha. Persistent wiki compiler and Obsidian-friendly knowledge vault for Sakha.

- **[microsoft](/plugins/reference/microsoft)** (`@sakha/microsoft-speech`) - included in Sakha. Adds text-to-speech provider support.

- **[microsoft-foundry](/plugins/reference/microsoft-foundry)** (`@sakha/microsoft-foundry`) - included in Sakha. Adds Microsoft Foundry model provider support to Sakha.

- **[migrate-claude](/plugins/reference/migrate-claude)** (`@sakha/migrate-claude`) - included in Sakha. Imports Claude Code and Claude Desktop instructions, MCP servers, skills, and safe configuration into Sakha.

- **[migrate-hermes](/plugins/reference/migrate-hermes)** (`@sakha/migrate-hermes`) - included in Sakha. Imports Hermes configuration, memories, skills, and supported credentials into Sakha.

- **[minimax](/plugins/reference/minimax)** (`@sakha/minimax-provider`) - included in Sakha. Adds MiniMax, MiniMax Portal model provider support to Sakha.

- **[mistral](/plugins/reference/mistral)** (`@sakha/mistral-provider`) - included in Sakha. Adds Mistral model provider support to Sakha.

- **[novita](/plugins/reference/novita)** (`@sakha/novita-provider`) - included in Sakha. Adds Novita, Novita AI, Novitaai model provider support to Sakha.

- **[nvidia](/plugins/reference/nvidia)** (`@sakha/nvidia-provider`) - included in Sakha. Adds NVIDIA model provider support to Sakha.

- **[oc-path](/plugins/reference/oc-path)** (`@sakha/oc-path`) - included in Sakha. Adds the sakha path CLI for oc:// workspace file addressing.

- **[ollama](/plugins/reference/ollama)** (`@sakha/ollama-provider`) - included in Sakha. Adds Ollama, Ollama Cloud model provider support to Sakha.

- **[open-prose](/plugins/reference/open-prose)** (`@sakha/open-prose`) - included in Sakha. OpenProse VM skill pack with a /prose slash command.

- **[openai](/plugins/reference/openai)** (`@sakha/openai-provider`) - included in Sakha. Adds OpenAI model provider support to Sakha.

- **[opencode](/plugins/reference/opencode)** (`@sakha/opencode-provider`) - included in Sakha. Adds OpenCode model provider support to Sakha.

- **[opencode-go](/plugins/reference/opencode-go)** (`@sakha/opencode-go-provider`) - included in Sakha. Adds OpenCode Go model provider support to Sakha.

- **[openrouter](/plugins/reference/openrouter)** (`@sakha/openrouter-provider`) - included in Sakha. Adds OpenRouter model provider support to Sakha.

- **[policy](/plugins/reference/policy)** (`@sakha/policy`) - included in Sakha. Adds policy-backed doctor checks for workspace conformance.

- **[runway](/plugins/reference/runway)** (`@sakha/runway-provider`) - included in Sakha. Adds video generation provider support.

- **[senseaudio](/plugins/reference/senseaudio)** (`@sakha/senseaudio-provider`) - included in Sakha. Adds media understanding provider support.

- **[sglang](/plugins/reference/sglang)** (`@sakha/sglang-provider`) - included in Sakha. Adds SGLang model provider support to Sakha.

- **[synthetic](/plugins/reference/synthetic)** (`@sakha/synthetic-provider`) - included in Sakha. Adds Synthetic model provider support to Sakha.

- **[telegram](/plugins/reference/telegram)** (`@sakha/telegram`) - included in Sakha. Adds the Telegram channel surface for sending and receiving Sakha messages.

- **[together](/plugins/reference/together)** (`@sakha/together-provider`) - included in Sakha. Adds Together model provider support to Sakha.

- **[tts-local-cli](/plugins/reference/tts-local-cli)** (`@sakha/tts-local-cli`) - included in Sakha. Adds text-to-speech provider support.

- **[vllm](/plugins/reference/vllm)** (`@sakha/vllm-provider`) - included in Sakha. Adds vLLM model provider support to Sakha.

- **[volcengine](/plugins/reference/volcengine)** (`@sakha/volcengine-provider`) - included in Sakha. Adds Volcengine, Volcengine Plan model provider support to Sakha.

- **[voyage](/plugins/reference/voyage)** (`@sakha/voyage-provider`) - included in Sakha. Adds memory embedding provider support.

- **[vydra](/plugins/reference/vydra)** (`@sakha/vydra-provider`) - included in Sakha. Adds Vydra model provider support to Sakha.

- **[web-readability](/plugins/reference/web-readability)** (`@sakha/web-readability-plugin`) - included in Sakha. Extract readable article content from local HTML web fetch responses.

- **[webhooks](/plugins/reference/webhooks)** (`@sakha/webhooks`) - included in Sakha. Authenticated inbound webhooks that bind external automation to Sakha TaskFlows.

- **[workboard](/plugins/reference/workboard)** (`@sakha/workboard`) - included in Sakha. Dashboard workboard for agent-owned issues and sessions.

- **[xai](/plugins/reference/xai)** (`@sakha/xai-plugin`) - included in Sakha. Adds xAI model provider support to Sakha.

- **[xiaomi](/plugins/reference/xiaomi)** (`@sakha/xiaomi-provider`) - included in Sakha. Adds Xiaomi, Xiaomi Token Plan model provider support to Sakha.

## Official external packages

68 plugins

- **[acpx](/plugins/reference/acpx)** (`@sakha/acpx`) - npm; SakhaHub. Sakha ACP runtime backend with plugin-owned session and transport management.

- **[amazon-bedrock](/plugins/reference/amazon-bedrock)** (`@sakha/amazon-bedrock-provider`) - npm; SakhaHub. Sakha Amazon Bedrock provider plugin with model discovery, embeddings, and guardrail support.

- **[amazon-bedrock-mantle](/plugins/reference/amazon-bedrock-mantle)** (`@sakha/amazon-bedrock-mantle-provider`) - npm; SakhaHub. Sakha Amazon Bedrock Mantle provider plugin for OpenAI-compatible model routing.

- **[anthropic-vertex](/plugins/reference/anthropic-vertex)** (`@sakha/anthropic-vertex-provider`) - npm; SakhaHub. Sakha Anthropic Vertex provider plugin for Claude models on Google Vertex AI.

- **[arcee](/plugins/reference/arcee)** (`@sakha/arcee-provider`) - npm; SakhaHub: `sakhahub:@sakha/arcee-provider`. Adds Arcee model provider support to Sakha.

- **[brave](/plugins/reference/brave)** (`@sakha/brave-plugin`) - npm; SakhaHub. Sakha Brave Search provider plugin for web search.

- **[cerebras](/plugins/reference/cerebras)** (`@sakha/cerebras-provider`) - npm; SakhaHub: `sakhahub:@sakha/cerebras-provider`. Adds Cerebras model provider support to Sakha.

- **[chutes](/plugins/reference/chutes)** (`@sakha/chutes-provider`) - npm; SakhaHub: `sakhahub:@sakha/chutes-provider`. Adds Chutes model provider support to Sakha.

- **[clickclack](/plugins/reference/clickclack)** (`@sakha/clickclack`) - npm; SakhaHub: `sakhahub:@sakha/clickclack`. Adds the Clickclack channel surface for sending and receiving Sakha messages.

- **[cloudflare-ai-gateway](/plugins/reference/cloudflare-ai-gateway)** (`@sakha/cloudflare-ai-gateway-provider`) - npm; SakhaHub: `sakhahub:@sakha/cloudflare-ai-gateway-provider`. Adds Cloudflare AI Gateway model provider support to Sakha.

- **[codex](/plugins/reference/codex)** (`@sakha/codex`) - npm; SakhaHub. Sakha Codex app-server harness and model provider plugin with a Codex-managed GPT catalog.

- **[copilot](/plugins/reference/copilot)** (`@sakha/copilot`) - npm; SakhaHub: `sakhahub:@sakha/copilot`. Registers the GitHub Copilot agent runtime.

- **[deepinfra](/plugins/reference/deepinfra)** (`@sakha/deepinfra-provider`) - npm; SakhaHub: `sakhahub:@sakha/deepinfra-provider`. Adds DeepInfra model provider support to Sakha.

- **[deepseek](/plugins/reference/deepseek)** (`@sakha/deepseek-provider`) - npm; SakhaHub: `sakhahub:@sakha/deepseek-provider`. Adds DeepSeek model provider support to Sakha.

- **[diagnostics-otel](/plugins/reference/diagnostics-otel)** (`@sakha/diagnostics-otel`) - npm; SakhaHub: `sakhahub:@sakha/diagnostics-otel`. Sakha diagnostics OpenTelemetry exporter for metrics, traces, and logs.

- **[diagnostics-prometheus](/plugins/reference/diagnostics-prometheus)** (`@sakha/diagnostics-prometheus`) - npm; SakhaHub: `sakhahub:@sakha/diagnostics-prometheus`. Sakha diagnostics Prometheus exporter for runtime metrics.

- **[diffs](/plugins/reference/diffs)** (`@sakha/diffs`) - npm; SakhaHub. Sakha read-only diff viewer plugin and file renderer for agents.

- **[diffs-language-pack](/plugins/reference/diffs-language-pack)** (`@sakha/diffs-language-pack`) - npm; SakhaHub: `sakhahub:@sakha/diffs-language-pack`. Adds syntax highlighting for languages outside the default diffs viewer set.

- **[discord](/plugins/reference/discord)** (`@sakha/discord`) - npm; SakhaHub. Sakha Discord channel plugin for channels, DMs, commands, and app events.

- **[exa](/plugins/reference/exa)** (`@sakha/exa-plugin`) - npm; SakhaHub: `sakhahub:@sakha/exa-plugin`. Adds web search provider support.

- **[feishu](/plugins/reference/feishu)** (`@sakha/feishu`) - npm; SakhaHub. Sakha Feishu/Lark channel plugin for chats and workplace tools (community maintained by @m1heng).

- **[firecrawl](/plugins/reference/firecrawl)** (`@sakha/firecrawl-plugin`) - npm; SakhaHub: `sakhahub:@sakha/firecrawl-plugin`. Adds agent-callable tools. Adds web fetch provider support. Adds web search provider support.

- **[fireworks](/plugins/reference/fireworks)** (`@sakha/fireworks-provider`) - npm; SakhaHub: `sakhahub:@sakha/fireworks-provider`. Adds Fireworks model provider support to Sakha.

- **[gmi](/plugins/reference/gmi)** (`@sakha/gmi-provider`) - npm; SakhaHub: `sakhahub:@sakha/gmi-provider`. Sakha GMI Cloud provider plugin.

- **[google-meet](/plugins/reference/google-meet)** (`@sakha/google-meet`) - npm; SakhaHub. Sakha Google Meet participant plugin for joining calls through Chrome or Twilio transports.

- **[googlechat](/plugins/reference/googlechat)** (`@sakha/googlechat`) - npm; SakhaHub. Sakha Google Chat channel plugin for spaces and direct messages.

- **[gradium](/plugins/reference/gradium)** (`@sakha/gradium-speech`) - npm; SakhaHub: `sakhahub:@sakha/gradium-speech`. Adds text-to-speech provider support.

- **[groq](/plugins/reference/groq)** (`@sakha/groq-provider`) - npm; SakhaHub: `sakhahub:@sakha/groq-provider`. Adds Groq model provider support to Sakha.

- **[inworld](/plugins/reference/inworld)** (`@sakha/inworld-speech`) - npm; SakhaHub: `sakhahub:@sakha/inworld-speech`. Inworld streaming text-to-speech (MP3, OGG_OPUS, PCM telephony).

- **[irc](/plugins/reference/irc)** (`@sakha/irc`) - npm; SakhaHub: `sakhahub:@sakha/irc`. Adds the IRC channel surface for sending and receiving Sakha messages.

- **[kilocode](/plugins/reference/kilocode)** (`@sakha/kilocode-provider`) - npm; SakhaHub: `sakhahub:@sakha/kilocode-provider`. Adds Kilocode model provider support to Sakha.

- **[kimi](/plugins/reference/kimi)** (`@sakha/kimi-provider`) - npm; SakhaHub: `sakhahub:@sakha/kimi-provider`. Adds Kimi, Kimi Coding model provider support to Sakha.

- **[line](/plugins/reference/line)** (`@sakha/line`) - npm; SakhaHub. Sakha LINE channel plugin for LINE Bot API chats.

- **[llama-cpp](/plugins/reference/llama-cpp)** (`@sakha/llama-cpp-provider`) - npm; SakhaHub. Local GGUF embeddings through node-llama-cpp.

- **[lobster](/plugins/reference/lobster)** (`@sakha/lobster`) - npm; SakhaHub. Lobster workflow tool plugin for typed pipelines and resumable approvals.

- **[matrix](/plugins/reference/matrix)** (`@sakha/matrix`) - SakhaHub: `sakhahub:@sakha/matrix`; npm. Sakha Matrix channel plugin for rooms and direct messages.

- **[mattermost](/plugins/reference/mattermost)** (`@sakha/mattermost`) - npm; SakhaHub: `sakhahub:@sakha/mattermost`. Adds the Mattermost channel surface for sending and receiving Sakha messages.

- **[memory-lancedb](/plugins/reference/memory-lancedb)** (`@sakha/memory-lancedb`) - npm; SakhaHub. Sakha LanceDB-backed long-term memory plugin with auto-recall, auto-capture, and vector search.

- **[moonshot](/plugins/reference/moonshot)** (`@sakha/moonshot-provider`) - npm; SakhaHub: `sakhahub:@sakha/moonshot-provider`. Adds Moonshot model provider support to Sakha.

- **[msteams](/plugins/reference/msteams)** (`@sakha/msteams`) - npm; SakhaHub. Sakha Microsoft Teams channel plugin for bot conversations.

- **[nextcloud-talk](/plugins/reference/nextcloud-talk)** (`@sakha/nextcloud-talk`) - npm; SakhaHub. Sakha Nextcloud Talk channel plugin for conversations.

- **[nostr](/plugins/reference/nostr)** (`@sakha/nostr`) - npm; SakhaHub. Sakha Nostr channel plugin for NIP-04 encrypted direct messages.

- **[openshell](/plugins/reference/openshell)** (`@sakha/openshell-sandbox`) - npm; SakhaHub. Sakha sandbox backend for the NVIDIA OpenShell CLI with mirrored local workspaces and SSH command execution.

- **[parallel](/tools/parallel-search)** (`@sakha/parallel-plugin`) - npm; SakhaHub: `sakhahub:@sakha/parallel-plugin`. Adds web search provider support.

- **[perplexity](/plugins/reference/perplexity)** (`@sakha/perplexity-plugin`) - npm; SakhaHub: `sakhahub:@sakha/perplexity-plugin`. Adds web search provider support.

- **[pixverse](/plugins/reference/pixverse)** (`@sakha/pixverse-provider`) - npm; SakhaHub: `sakhahub:@sakha/pixverse-provider`. Sakha PixVerse video generation provider plugin.

- **[qianfan](/plugins/reference/qianfan)** (`@sakha/qianfan-provider`) - npm; SakhaHub: `sakhahub:@sakha/qianfan-provider`. Adds Qianfan model provider support to Sakha.

- **[qqbot](/plugins/reference/qqbot)** (`@sakha/qqbot`) - npm; SakhaHub. Sakha QQ Bot channel plugin for group and direct-message workflows.

- **[qwen](/plugins/reference/qwen)** (`@sakha/qwen-provider`) - npm; SakhaHub: `sakhahub:@sakha/qwen-provider`. Adds Qwen, Qwen Cloud, Model Studio, DashScope, Qwen Oauth, Qwen Portal, Qwen CLI model provider support to Sakha.

- **[raft](/plugins/reference/raft)** (`@sakha/raft`) - npm; SakhaHub. Sakha Raft channel plugin for secure CLI wake bridges.

- **[searxng](/plugins/reference/searxng)** (`@sakha/searxng-plugin`) - npm; SakhaHub: `sakhahub:@sakha/searxng-plugin`. Adds web search provider support.

- **[signal](/plugins/reference/signal)** (`@sakha/signal`) - npm; SakhaHub: `sakhahub:@sakha/signal`. Adds the Signal channel surface for sending and receiving Sakha messages.

- **[slack](/plugins/reference/slack)** (`@sakha/slack`) - npm; SakhaHub. Sakha Slack channel plugin for channels, DMs, commands, and app events.

- **[sms](/plugins/reference/sms)** (`@sakha/sms`) - npm; SakhaHub: `sakhahub:@sakha/sms`. Twilio SMS channel plugin for Sakha text messages.

- **[stepfun](/plugins/reference/stepfun)** (`@sakha/stepfun-provider`) - npm; SakhaHub: `sakhahub:@sakha/stepfun-provider`. Adds StepFun, StepFun Plan model provider support to Sakha.

- **[synology-chat](/plugins/reference/synology-chat)** (`@sakha/synology-chat`) - npm; SakhaHub. Synology Chat channel plugin for Sakha channels and direct messages.

- **[tavily](/plugins/reference/tavily)** (`@sakha/tavily-plugin`) - npm; SakhaHub: `sakhahub:@sakha/tavily-plugin`. Adds agent-callable tools. Adds web search provider support.

- **[tencent](/plugins/reference/tencent)** (`@sakha/tencent-provider`) - npm; SakhaHub: `sakhahub:@sakha/tencent-provider`. Adds Tencent TokenHub model provider support to Sakha.

- **[tlon](/plugins/reference/tlon)** (`@sakha/tlon`) - npm; SakhaHub. Sakha Tlon/Urbit channel plugin for chat workflows.

- **[tokenjuice](/plugins/reference/tokenjuice)** (`@sakha/tokenjuice`) - npm; SakhaHub: `sakhahub:@sakha/tokenjuice`. Compacts exec and bash tool results with tokenjuice reducers.

- **[twitch](/plugins/reference/twitch)** (`@sakha/twitch`) - npm; SakhaHub. Sakha Twitch channel plugin for chat and moderation workflows.

- **[venice](/plugins/reference/venice)** (`@sakha/venice-provider`) - npm; SakhaHub: `sakhahub:@sakha/venice-provider`. Adds Venice model provider support to Sakha.

- **[vercel-ai-gateway](/plugins/reference/vercel-ai-gateway)** (`@sakha/vercel-ai-gateway-provider`) - npm; SakhaHub: `sakhahub:@sakha/vercel-ai-gateway-provider`. Adds Vercel AI Gateway model provider support to Sakha.

- **[voice-call](/plugins/reference/voice-call)** (`@sakha/voice-call`) - npm; SakhaHub. Sakha voice-call plugin for Twilio, Telnyx, and Plivo phone calls.

- **[whatsapp](/plugins/reference/whatsapp)** (`@sakha/whatsapp`) - SakhaHub: `sakhahub:@sakha/whatsapp`; npm. Sakha WhatsApp channel plugin for WhatsApp Web chats.

- **[zai](/plugins/reference/zai)** (`@sakha/zai-provider`) - npm; SakhaHub: `sakhahub:@sakha/zai-provider`. Adds Z.AI model provider support to Sakha.

- **[zalo](/plugins/reference/zalo)** (`@sakha/zalo`) - npm; SakhaHub. Sakha Zalo channel plugin for bot and webhook chats.

- **[zalouser](/plugins/reference/zalouser)** (`@sakha/zalouser`) - npm; SakhaHub. Sakha Zalo Personal Account plugin via native zca-js integration.

## Source checkout only

3 plugins

- **[qa-channel](/plugins/reference/qa-channel)** (`@sakha/qa-channel`) - source checkout only. Adds the QA Channel surface for sending and receiving Sakha messages.

- **[qa-lab](/plugins/reference/qa-lab)** (`@sakha/qa-lab`) - source checkout only. Sakha QA lab plugin with private debugger UI and scenario runner.

- **[qa-matrix](/plugins/reference/qa-matrix)** (`@sakha/qa-matrix`) - source checkout only. Matrix QA transport runner and substrate.
