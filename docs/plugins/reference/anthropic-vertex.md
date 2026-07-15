---
summary: "Sakha Anthropic Vertex provider plugin for Claude models on Google Vertex AI."
read_when:
  - You are installing, configuring, or auditing the anthropic-vertex plugin
title: "Anthropic Vertex plugin"
---

# Anthropic Vertex plugin

Sakha Anthropic Vertex provider plugin for Claude models on Google Vertex AI.

## Distribution

- Package: `@sakha/anthropic-vertex-provider`
- Install route: npm; SakhaHub

## Surface

providers: anthropic-vertex

<!-- sakha-plugin-reference:manual-start -->

## Claude Fable 5

Use `anthropic-vertex/claude-fable-5` where the model is available in your Google Cloud region.
Fable 5 always uses adaptive thinking and defaults to `high` effort. `/think off` and
`/think minimal` use `low` effort because the model does not support disabling thinking.

<!-- sakha-plugin-reference:manual-end -->
