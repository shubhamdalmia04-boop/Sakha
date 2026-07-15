# @sakha/openshell-sandbox

Official NVIDIA OpenShell sandbox backend for Sakha.

This plugin lets Sakha use OpenShell-managed sandboxes with mirrored local workspaces and SSH command execution.

## Install

```bash
sakha plugins install @sakha/openshell-sandbox
```

Restart the Gateway after installing or updating the plugin.

## Configure

Use the OpenShell docs for credentials, workspace mirroring, runtime selection, and troubleshooting:

- https://docs.sakha.ai/gateway/openshell

## Package

- Plugin id: `openshell`
- Package: `@sakha/openshell-sandbox`
- Minimum Sakha host: `2026.5.12-beta.1`
