# analytics-reporting-mcp

An MCP server that will pull predefined datasets from the Umami API, so reports can be built from them.

> **Status:** skeleton. The server runs and can check its connection to Umami. It does not pull any datasets yet.

## Tools

| Tool | What it does |
| --- | --- |
| `isUmamiConnected` | Checks that the Umami API can be reached and accepts the configured credentials. Returns `reachable`, `authenticated`, `apiUrl` and a one-line `message`. A failed check is a normal result, not an error. |
| `getVersion` | Returns the server's `name` and `version`. A released image reports its release version. A local build reports `0.0.0-dev`. |

Both tools only read. `isUmamiConnected` logs in (with `auth: login`), then reads the current user (`GET /me`). Only a reachable Umami that accepts the credentials answers with a user. The check does not follow redirects, so the credentials go only to the configured URL.

## Configuration

The server reads two YAML files when it starts. It refuses to start if either file is missing, has an unknown key or holds a value that is not valid. The error names the bad key, never its value.

| File | Environment variable | Example | What it holds |
| --- | --- | --- | --- |
| Config | `CONFIG_FILE` (default `config.yaml`) | [`config.example.yaml`](config.example.yaml) | Logging, transport, listen address, Umami API URL and auth method |
| Secrets | `SECRETS_FILE` (default `secrets.yaml`) | [`secrets.example.yaml`](secrets.example.yaml) | Umami username and password, or API key |

These two paths are the only environment variables ([`.env.example`](.env.example)). `config.yaml`, `secrets.yaml` and `.env` are gitignored.

`umami.apiUrl` must use `https`. Plain `http` is allowed only for `localhost`, `127.0.0.1` and `[::1]`, because the credentials are sent to this URL. It must not hold a username or password. If Umami answers with a redirect, set `apiUrl` to the final URL.

Logging uses [pino](https://getpino.io). It writes to stderr.

- **`logging.level`**: `DEBUG`, `INFO` (default), `WARNING` or `ERROR`. Entries below the level are dropped.
- **`logging.json`**: `false` (default) writes readable lines for a terminal. `true` writes one JSON object per line, with `severity`, `message` and `time`, the fields Google Cloud Logging reads. The Helm chart sets it to `true`.

Fields named `password`, `apiKey`, `token`, `authorization` or `x-umami-api-key` are logged as `[redacted]`.

Umami auth methods:

- **`login`**: for a self-hosted Umami, such as `https://uwa.interledger.org/api`. The server logs in with a username and password. Use a view-only Umami user.
- **`apiKey`**: for Umami Cloud (`https://api.umami.is/v1`). The server sends the key in the `x-umami-api-key` header.

Transports:

- **`http`**: Streamable HTTP on `http://<host>:<port>/mcp`, with a health check on `/healthz`. The health check does not call Umami, so an Umami outage does not restart the pod.
- **`stdio`**: for an MCP client that starts the server itself. Logs go to stderr, so stdout carries only MCP messages.

The MCP endpoint has no authentication yet. Keep it on `127.0.0.1` locally, and inside the cluster (the chart creates a `ClusterIP` Service and no Ingress).

## Run it locally

You need Node.js 24 or later (the image runs Node.js 26, see [`.nvmrc`](.nvmrc)).

```bash
cd analytics-reporting-mcp
npm ci
cp config.example.yaml config.yaml
cp secrets.example.yaml secrets.yaml   # then fill in the Umami credentials
npm run dev                            # or: npm run build && npm start
```

Add it to Claude Code:

```bash
# HTTP, while the server runs:
claude mcp add --transport http analytics-reporting http://127.0.0.1:3000/mcp

# stdio, with `transport: stdio` in a config file. Build first: it runs dist/main.js.
npm run build
claude mcp add analytics-reporting \
  --env CONFIG_FILE="$PWD/config.stdio.yaml" --env SECRETS_FILE="$PWD/secrets.yaml" \
  -- node "$PWD/dist/main.js"
```

## Test

| Command | What it runs |
| --- | --- |
| `npm run check` | Type check, lint, format check and unit tests |
| `npm run test:coverage` | Unit tests with coverage thresholds (CI runs this) |
| `helm unittest helm/analytics-reporting-mcp` | Chart unit tests (needs the [helm-unittest](https://github.com/helm-unittest/helm-unittest) plugin) |
| `helm lint helm/analytics-reporting-mcp -f helm/analytics-reporting-mcp/ci/minimal-values.yaml` | Chart lint |
| `docker build -t analytics-reporting-mcp .` | The image |

The unit tests never call Umami. They replace `fetch` with a stub, and they run MCP clients against the server in memory and over HTTP.

## Code layout

```
src/
  main.ts                 # Entry point: load settings, start a transport
  settings.ts             # The only module that reads the environment and the YAML files
  server.ts               # Builds an McpServer with every tool
  logger.ts               # pino logger: readable or JSON lines, to stderr
  version.ts              # Name and version from package.json
  tools/                  # One file per MCP tool
  umami/connection.ts     # The Umami connection check
  transports/http.ts      # Streamable HTTP server, /mcp and /healthz
test/                     # Vitest unit tests
helm/analytics-reporting-mcp/   # Helm chart, with helm-unittest tests in tests/
scripts/next-version.sh   # Computes the next release version
cliff.toml                # git-cliff config: version bumps and release notes
```

## Deploy with Helm

The chart is published to `oci://ghcr.io/interledger/charts/analytics-reporting-mcp`. Its version is always the same as the image version, and it runs the image of that version by default.

```bash
helm install analytics-reporting-mcp oci://ghcr.io/interledger/charts/analytics-reporting-mcp \
  --version <version> \
  --set config.umami.apiUrl=https://uwa.interledger.org/api \
  --set secretsExternal=<existing-secret-with-a-secrets.yaml-key>
```

See [the chart README](helm/analytics-reporting-mcp/README.md) for its values.

## Releases

A release publishes three things with one version, for example `1.4.0`:

- the image `ghcr.io/interledger/analytics-reporting-mcp:1.4.0` (linux/amd64 and linux/arm64)
- the chart `oci://ghcr.io/interledger/charts/analytics-reporting-mcp`, with chart version and `appVersion` both `1.4.0`
- the git tag and GitHub release `analytics-reporting-mcp-v1.4.0`, with release notes

The [release workflow](../.github/workflows/analytics-reporting-mcp-release.yml) runs when a change to `analytics-reporting-mcp/` (or to its workflows) reaches `main`. It runs the same checks as pull requests, then computes the next version from the [conventional commits](https://www.conventionalcommits.org/) that touched this folder since the last release:

| Commits since the last release | Bump |
| --- | --- |
| Any breaking change (`feat!:` or a `BREAKING CHANGE:` footer) | major |
| Any `feat:` | minor |
| Anything else, including commits without a conventional message | patch |

The first release is `0.1.0`. Commits to other folders of the repository do not count.

**Release again:** run the workflow by hand (Actions → *analytics-reporting-mcp release* → *Run workflow*, on `main`). It releases a patch, or the bump the commits ask for if that is larger. Use it after a failed run, or to pick up a new base image.

The tag is created first, before anything is published, and creating it fails if the tag exists. So a version is published only once, from one commit, and never overwritten. A run that fails after the tag leaves that version unpublished; release again by hand to publish the next patch.

To see the next version locally: `scripts/next-version.sh auto` (or `patch`). It needs the tags (`git fetch --tags`).

## Why it is built this way

- **MCP SDK v2** (`@modelcontextprotocol/server`), the stable SDK line. It serves both the 2026-07-28 protocol and older clients.
- **YAML files for settings, environment only for their paths:** one place to read every setting, the same files locally and in the cluster (a ConfigMap and a Secret), and the secrets stay out of the config.
- **One version for image and chart:** the chart's default image tag is its `appVersion`, so a chart version always runs the code it was released with.
- **git-cliff for versioning:** it reads conventional commits and can limit them to one folder, which this repository needs, because other parts of it will be released on their own. `scripts/next-version.sh` adds the first version and the manual patch release.
- **The `common` library chart** from [interledger/charts](https://github.com/interledger/charts), like other Interledger charts.
