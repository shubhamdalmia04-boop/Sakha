# @sakha/diagnostics-prometheus

Official Prometheus diagnostics exporter for Sakha.

This plugin exposes Sakha Gateway runtime metrics in Prometheus text format for Prometheus, Grafana, VictoriaMetrics, and compatible scrapers.

## Install

```bash
sakha plugins install @sakha/diagnostics-prometheus
```

Restart the Gateway after installing or updating the plugin.

## Configure

Enable the plugin and set the scrape endpoint options in `plugins.entries.diagnostics-prometheus.config`.

The full config surface, metric names, and scrape examples live in the docs:

- https://docs.sakha.ai/gateway/prometheus

## Package

- Plugin id: `diagnostics-prometheus`
- Package: `@sakha/diagnostics-prometheus`
- Minimum Sakha host: `2026.4.25`
