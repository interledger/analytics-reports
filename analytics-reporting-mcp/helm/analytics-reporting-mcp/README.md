# analytics-reporting-mcp chart

Runs the analytics-reporting-mcp server, an MCP server for Umami data, over Streamable HTTP. The Service is `ClusterIP` on port 80, and the MCP endpoint is `/mcp`.

The chart version and the image version are always the same. With no image tag set, the chart runs the image of its own `appVersion`.

## Values

| Value | Description |
| --- | --- |
| `config` | The server's config file, held in a ConfigMap. The chart writes it whole, so any key of `config.example.yaml` in the server folder can be set here, such as `umami.timeoutMs` or `renderer.timeoutMs`. Keys not set take the server's defaults: the context, prompts and Chromium of the image. Set `config.umami.apiUrl`: the chart does not check it, but the server refuses to start without a valid URL, so the pod restarts until it's set. See [Configuration](../../README.md#configuration). |
| `config.logging` | `level` (`DEBUG`, `INFO`, `WARNING` or `ERROR`) and `json`. `json: true` (the default here) writes JSON lines for Google Cloud Logging. |
| `config.server.host` | `0.0.0.0`, so the Service can reach the pod. |
| `config.server.port` | The container port. The chart builds the port named `http` from it. Don't add a port named `http` to `app.ports`. |
| `config.server.transport` | Must be `http`. |
| `config.server.allowedHosts` | The `Host` headers the MCP endpoint accepts. The default, `[]`, accepts any. Set the Service's names to guard against DNS rebinding. |
| `config.sites` | The sites the reports cover, by context folder name: `displayName` (the site's name in the report), `websiteId` (the website ID in Umami), `lowVolumeThreshold`, `anomalyThresholdPercent`, `anomalyThresholdPoints` and `eventsTrackedSince` (the day the site's event schema shipped, quoted `"YYYY-MM-DD"`: blocks before it give event lists and rates no baseline). The default holds `interledger-org`, whose website ID belongs to the Umami at `uwa.interledger.org`. Helm merges your `config.sites` into the default, so to drop it set `interledger-org: null`. The server refuses to start without a site, or when a site has no folder in the image's context folder. |
| `secret` | The server's secrets file, held in a Secret: `umami.apiKey`. |
| `secretsExternal` | Name of an existing Secret with a `secrets.yaml` key, used instead of `secret`. |
| `app` | The component values of the [`common`](https://github.com/interledger/charts) library chart: replicas, image, resources, probes, extra env, volumes, scheduling. The default resources are a 256Mi memory request and a 1Gi limit: Chromium starts for each PDF (see [Why it is built this way](../../README.md#why-it-is-built-this-way)). |
| `securityContext`, `podSecurityContext` | Run as a non-root user with a read-only root filesystem and no capabilities. The chart mounts a writable `/tmp` (an `emptyDir`, at most 256Mi) for Chromium. |

A change to `config` or `secret` rolls the pods. A change to the Secret named in `secretsExternal` does not: the chart does not own it. Restart the pods after you change it (`kubectl rollout restart deployment/<name>`), and before you revoke the old credentials. A Helm rollback does not restore it.

## Test

```bash
helm lint . --values ci/minimal-values.yaml
helm unittest .
```
