# analytics-reporting-mcp

An MCP server that pulls the figures of the biweekly report from the Umami API and serves the [context files](../README.md#context-files) that explain them, and the prompt for writing the report. The agent gives all three to Claude, which writes the report's sections. `renderReport` then fills the PDF template with them and returns the PDF (see [How it works](../README.md#how-it-works)).

> **Status:** the report covers `traffic`, `sources`, `topPages`, `clicks` and `audience` end to end: figures, prompt, checks and PDF.

## Tools

| Tool | What it does |
| --- | --- |
| `isUmamiConnected` | Checks that the Umami API can be reached and accepts the configured API key. Returns `reachable`, `authenticated`, `apiUrl` and a one-line `message`. A failed check is a normal result, not an error. |
| `getVersion` | Returns the server's `name` and `version`. A released image reports its release version. A local build reports `0.0.0-dev`. |
| `getReportData` | Takes a `site` (a key of `sites` in the config file, for example `interledger-org`) and an optional `to`, the last day of the period (`YYYY-MM-DD`, UTC, before today; default yesterday). Returns the Umami figures of the report for the 14 days ending on `to`, with the changes already worked out: traffic against the 3- and 6-month baselines, the previous two weeks and the same two weeks last year; lists and rates against the 3-month baseline. See [Report data](#report-data). An unknown site, a period that is not over, or a failed Umami request is an error. |
| `getReportInstructions` | Takes nothing. Returns the prompt for writing the biweekly report, in Markdown: [`prompts/biweekly-report.md`](../prompts/biweekly-report.md). See [Prompts](#prompts). |
| `getAnswerInstructions` | Takes nothing. Returns the prompt for answering a question about a site's analytics, in Markdown: [`prompts/answering-questions.md`](../prompts/answering-questions.md). See [Prompts](#prompts). |
| `renderReport` | Takes a `site`, `to` (required: copy `period.to` from `getReportData`) and the `sections` Claude wrote. Fetches the figures again, checks the sections against them, and returns the report as a tagged PDF: an embedded resource `report:///<site>/<to>.pdf` (`application/pdf`), plus a line with the file name (`<site>-traffic-report-<to>.pdf`) and page count. See [Report PDF](#report-pdf). |
| `getReportContext` | Takes a `site` (a folder of `context/`, for example `interledger-org`) and a reporting period (`from` and `to`, `YYYY-MM-DD`). Returns the context documents for that report, each with its whole text: the files for every site, the site's own files, and of the dated files (those with `sent_at`, such as newsletter issues) only the ones sent in the period or in the `context.lookbackDays` before it. An unknown site is an error that lists the known sites. A period that starts after it ends is an error. |

Every tool only reads. `getReportData` and `renderReport` each make up to 121 requests. The server sends at most 3 at a time, across all tool calls, so two reports at once share them:

- 35 to `GET /websites/:websiteId/stats`: 14 for the site, one for each 2-week window and one for the same two weeks last year, and 21 for the visitors to the grant, newsletter and contact pages, in the period and the 6 blocks of the 3-month baseline.
- 44 to `GET /websites/:websiteId/metrics/expanded`: channels, referrers, UTM campaigns, page paths, countries and languages for the period and the 6 blocks, and entry and exit pages for the period.
- 14 to `GET /websites/:websiteId/event-data/values`: clicks out by destination and by page section, for the period and the 6 blocks.
- 28 to `GET /websites/:websiteId/events/stats`: the visitors who took each conversion step (two for the newsletter: English and Spanish), for the period and the 6 blocks.

Event requests skip the blocks that start before the site's `eventsTrackedSince`. Each fails if any request fails: a report is never built from part of its data. `isUmamiConnected` reads the current user (`GET /me`) with the API key. Only a reachable Umami that accepts the key answers with a user. The check does not follow redirects, so the key goes only to the configured URL.

## Report data

`getReportData` returns one key per report section, next to the windows of the report. Every figure has a fixed dotted path. These paths are the interface for the PDF template and for the figure references Claude writes in the report's sections (it never types a number), so renaming one is a breaking change. Units are in the key names.

**Windows** (whole days, UTC): the period is the 14 days ending on `to`. Before it come 12 back-to-back 14-day blocks. The 3-month baseline is the latest 6 blocks (84 days), the 6-month baseline all 12 (168 days). The previous two weeks are the newest block. The same two weeks last year are the period moved back 364 days (52 weeks), so weekdays line up.

| Path | Meaning |
| --- | --- |
| `site`, `websiteId` | The site key and its website ID in Umami |
| `siteName` | The site's name for readers, such as `interledger.org`: its `displayName`, or the site key without one. The PDF and the Slack message use it |
| `collectedAt` | When the figures were requested from Umami, ISO 8601 in UTC. Umami can still revise a past period slightly. `renderReport` fetches the same closed days again (same `site` and `to`) and checks the references against that fetch |
| `period.from`, `period.to` | The 14 days of the report |
| `previousPeriod.from`, `previousPeriod.to` | The 14 days before the period: the newest block |
| `lastYear.from`, `lastYear.to` | The same 14 days last year: 364 days before the period |
| `baselines.threeMonths`, `baselines.sixMonths` | `from`, `to` and `blockCount` of each baseline |
| `notes` | How to read the figures (visitor estimates, monthly visitor ID) |
| `traffic.<window>.visitors` / `.visits` / `.pageviews` / `.bounces` / `.totaltimeSeconds` | Counts. `<window>` is `period`, `threeMonths`, `sixMonths`, `previousPeriod` or `lastYear`. Baselines are the mean per block, rounded. `lastYear.visits` 0 means Umami has no data for last year (before tracking) |
| `traffic.<window>.bounceRatePercent` | Bounces ÷ visits × 100, 1 decimal. `null` without visits |
| `traffic.<window>.avgVisitDurationSeconds` | Time ÷ visits, whole seconds. `null` without visits |
| `traffic.changes.<metric>.<baseline>.percentChange` | Change of the period against the baseline, in %, 1 decimal. `<metric>` is `visitors`, `visits`, `pageviews` or `avgVisitDurationSeconds`; `<baseline>` is `threeMonths`, `sixMonths`, `previousPeriod` or `lastYear` |
| `traffic.changes.bounceRatePercent.<baseline>.pointChange` | Change in percentage points, 1 decimal |
| `traffic.changes.<metric>.<baseline>.lowVolume` | `true` when the period or the baseline is below the site's `lowVolumeThreshold` (for rates: its visits). The change is then `null`: report low volume, not a % |
| `traffic.changes.<metric>.anomaly` | `up` or `down` when the change is at least the site's threshold against both the 3- and 6-month baselines, in the same direction, and neither side is low volume; else `null`. The threshold is `anomalyThresholdPercent` (`anomalyThresholdPoints` for the bounce rate). The report explains only flagged metrics. Changes against `previousPeriod` and `lastYear` are shown, never flagged |
| `traffic.blocks[]` | The raw Umami figures of each block, oldest first, so every baseline can be traced |
| `sources.channels`, `sources.referrers`, `sources.campaigns` | Lists by visits: every channel with visits (Umami's grouping: `direct`, `organicSearch`, `referral`, `email`, `llm`, …), the top 5 referring websites (domains) and the top 5 UTM campaigns (`utm_campaign`, merged case-insensitively and labeled in lowercase). Each has a `total`, all visits in the period (`traffic.period.visits`), and `items[]`: shares are out of all visits, so referrers' and campaigns' add up to less than 100% |
| `topPages` | List: the top 10 pages by views, as raw paths (`/grant/` and `/es/grant/` apart, pagination apart). `total` is all views in the period (`traffic.period.pageviews`), since Umami cuts the path list at 500 rows. Each item also has `entries` and `exits`: the visits that started and ended on the page, in the period only (no typical); 0 when the page is not in Umami's first 500 entry or exit pages |
| `clicks.destinations`, `clicks.bySection` | Lists by clicks (events with `destination-section` `external`): the top 5 destinations (the site's buckets, such as `submittable` or `github`; `other_external` is named "Other sites") and the top 5 page sections the clicks came from (grouped paths, such as `grant` or `blog`). `total` is all clicks out in the period. `other`: the clicks outside the top 5, `value` = `total` − the items' sum (never negative) and `sharePercent` (`null` when `total` is 0); readers see it as "All other destinations" or "All other sections". Blocks before the site's `eventsTrackedSince` give no baseline |
| `clicks.rates.<step>` | `<step>` is `grant` (grant pages → Submittable), `newsletter` or `contact` (submit clicks, never signups). `clickers`: unique visitors who took the step (`events/stats`); `visitors`: unique visitors to the page(s) (`/grant/`, `/subscribe/`, `/contact/`, Spanish included). `ratePercent` = clickers ÷ visitors × 100, 1 decimal, `null` without visitors. `typicalRatePercent`: the same over the 6 blocks (their clickers ÷ their visitors), `null` when a block predates `eventsTrackedSince` or the blocks have no visitors. `change.pointChange` in points: `null` with `lowVolume` (page visitors in the period or the blocks' mean under `lowVolumeThreshold`), or when either rate is `null`. Never flagged |
| `audience.countries`, `audience.languages` | Lists: the top 5 countries and browser languages by visits. Each has a `total` (the sum of all the list's rows in the period, which can differ from `traffic.period.visits`) and `items[]` |
| `<list>.items[i].label` / `.name` | The value as Umami records it (`organicSearch`, `DE`, `en`, `/grant/`; `Unknown` when it has none), and its name for readers (`Search`, `Germany`, `English`; a page's name is its path). Cite `name` in text |
| `<list>.items[i].value` / `.sharePercent` | The period's count in the list's measure (visits; views for `topPages`; clicks for `clicks`), and its share of `total` in %, 1 decimal (`null` when `total` is 0) |
| `<list>.items[i].typical` | The mean count per block over the 6 blocks of the 3-month baseline, rounded; a block without the item counts as 0. `null` (no baseline) when a block predates tracking, or when Umami cut a block at its 500-row limit before the item |
| `<list>.items[i].change` | `percentChange` against `typical`, with `lowVolume` as for traffic, and `noRecentHistory`: nothing in the 3-month blocks but some in the period, shown as "none before". Never "new": Umami has no publish dates, so an older item that came back looks the same. List changes are never flagged |

Changes are worked out from the figures as returned (rounded), so a reader who redoes the arithmetic gets the same result. Halves round away from zero (−2.25 → −2.3). A change is also `null` when the baseline is 0.

Each request is retried once, after 1 s, on a server error, timeout or network failure. A second failure, or any other failure, fails the call: a report is never built from part of its data.

Windows before 2026-09-02 come from the old interledger.org site. Totals can be compared across that date; paths and events can't (see `context/interledger-org/intorg-analytics-guide.md`). Known gaps in the Umami data, and when each site's tracking began, are listed in [`context/umami.md`](../context/umami.md). Umami returns zeros for days before tracking began, and the baselines average them in.

## Report PDF

Claude never sends a number. It sends `renderReport` three text sections, with each figure as a placeholder: its path in the `getReportData` output in double braces, such as `{{traffic.changes.visitors.threeMonths.percentChange}}`. The tool's input schema describes the contract, so the agent sees it with the tool.

| Section | What it holds |
| --- | --- |
| `summary` | 2 to 4 bullets, at most 25 words each |
| `anomalies` | One entry per flagged metric, none for the others: `metric` (a key of `traffic.changes`), an `explanation` of at most 60 words, and optional `contextPaths` (the paths of the `getReportContext` documents it relies on) |
| `trafficNote` | 1 to 3 sentences, at most 60 words: what a reader needs to read the figures fairly |

`renderReport` fetches the figures again, then checks the sections against them ([`src/render/figureReferences.ts`](src/render/figureReferences.ts)). It rejects:

- a placeholder whose path is not in the data, leads to an object or to `null` (low volume, no baseline), or to a value the report cannot show
- a digit or a brace outside a placeholder: a typed number cannot be checked
- an anomaly entry for a metric that is not flagged, a flagged metric with no entry, or two entries for one metric
- a `contextPaths` entry that `getReportContext` does not return for the site and period
- a summary of fewer than 2 or more than 4 bullets, an empty text, or a text over its word limit (a placeholder counts as one word)

A rejection is an error whose text starts with `The sections were rejected.` and lists every problem, so the agent can fix them all and call again. Any other error (an unknown site, a period that is not over, a failed Umami request, a failed render) has another opening: the prompt tells the agent to stop on it and post no report.

The page is HTML built by typed functions ([`src/render/template/`](src/render/template/)): an `html` tag escapes every value, so the LLM's text can never become markup. The template formats every figure from its path (`+12.3%`, `−4.0%`, `+1.2 pts`, `1,234`, `1m 23s`, `December 1, 2026`). The page has, in order:

- a header with the logo, the title, the site's name and the period
- the summary
- a tile per metric: the change against the 3- and 6-month typical two weeks, each with ▲/▼ **and** its sign, and a *Low volume* or *Unusual change* badge. A smaller line under them gives the change against the previous two weeks and the same two weeks last year, for context, never flagged (*no data* for last year when Umami has none)
- the unusual changes, each with a *Based on* line naming its `contextPaths`
- a chart of visitors per two weeks
- the top pages, sources and audience lists, in that order, as bar lists: a bar per item, with a dark tick for its typical two weeks over the last three months only when the item shows a change, and a key under each section that has a tick. Each item shows its value, share and change, or *No baseline*, *None before* or *Low volume* instead of a change. A top page's path sits on its own line above its bar; its entries and exits stay in the data only. Bars are hidden from screen readers; the figures beside them, in the same rows, are real text. An empty list says *No data for this period.*
- the clicks out section: a pie per list, by destination and by page section, largest slice first and clockwise from 12 o'clock, with a gray *All other destinations* or *All other sections* slice for the clicks outside the top 5 (left out when 0). Every slice's share is printed on the pie: inside a slice of 8% or more, and for a smaller one in a column beside the pie, joined to its slice by a thin line, with labels pushed apart so they never overlap. Beside each pie, a legend table names every slice with its swatch, clicks and change (the remainder has no typical, so no change). Each pie is an image whose description lists every slice with its clicks and share. An empty list says *No data for this period.* Then a tile per conversion step, like the key figures: the rate (clicked ÷ page visitors), its change in points against the typical rate, the typical rate (only *No baseline* when there is none), how many of the page's visitors clicked, and a *Low volume* badge when the page had few visitors (then the tile gives only the typical rate, no change). Last, a note that submit clicks are not signups
- the traffic note
- a fixed *How to read this report* text: the flagging rule with the site's thresholds, the low-volume rule, and how to read lists, their typical tick and rates
- a footer with the notes on the figures, when they were collected, and the server's name and version

Headless Chromium prints the page to A4 ([`src/render/pdf.ts`](src/render/pdf.ts)). The PDF is tagged, with an outline from the headings and the page's reading order; the chart is an image with a description that gives every value. Each render starts its own browser and closes it afterwards, whatever happens. The page runs no JavaScript and every network request is blocked: the stylesheet, the Poppins fonts and the logo in [`assets/`](assets/) are inlined, and the server reads them once, when it starts. A render that takes longer than `renderer.timeoutMs` fails.

## Resources

Each Markdown file of the repository's [`context/`](../context/) folder is a resource, so a client can list and read the context without a tool call. The URI is the file's path, for example `context:///interledger-org/intorg-analytics-guide.md`. The resource's title is the frontmatter `title`, else the first `#` heading. Its description is the frontmatter `description`, else the first line of prose.

The server reads the folder once, when it starts. It refuses to start if the folder holds no Markdown file, or if a file's frontmatter is not valid YAML or has a `sent_at` that is not an ISO 8601 date and time. The unit tests load the real folder, so a bad context file fails the checks of its pull request.

The image holds the context folder of the commit it was built from, at `/app/context`. A change to the context reaches the server through a new release.

## Prompts

The agent has only MCP tools, no files, so the server serves the prompts. Both are site-agnostic.

- `getReportInstructions` returns [`prompts/biweekly-report.md`](../prompts/biweekly-report.md): the steps of a report run, how to read the figures, the placeholder and no-digit rules, and what goes in the sections it sends to `renderReport`.
- `getAnswerInstructions` returns [`prompts/answering-questions.md`](../prompts/answering-questions.md): which tools to call for a question in Slack (`getReportData` for a report period, the Umami MCP for anything else), the rules for figures, and the answer format. A request to write or post the report sends the agent to `getReportInstructions` instead.

The server reads both files once, when it starts, and refuses to start without either. The unit tests load the real files, so a missing or renamed prompt fails the checks of its pull request.

The image holds the prompts folder of the commit it was built from, at `/app/prompts`. A change to a prompt reaches the server through a new release.

## Configuration

The server reads two YAML files when it starts. It refuses to start if either file is missing or holds a value that is not valid, or if the config file has an unknown key. The error names the bad key, never its value.

| File | Environment variable | Example | What it holds |
| --- | --- | --- | --- |
| Config | `CONFIG_FILE` (default `config.yaml`) | [`config.example.yaml`](config.example.yaml) | Logging, transport, listen address, context and prompts folders, PDF renderer, sites and Umami API URL |
| Secrets | `SECRETS_FILE` (default `secrets.yaml`) | [`secrets.example.yaml`](secrets.example.yaml) | Umami API key |

These two paths are the only environment variables the server reads ([`.env.example`](.env.example)). The tests also read `BROWSER_PATH` (see [Test](#test)). The server does not load `.env` itself: export the variables, or start it with `node --env-file=.env`. `config.yaml`, `secrets.yaml` and `.env` are gitignored.

`server.host` (default `127.0.0.1`) and `server.port` (default 3000) are where the `http` transport listens. `server.allowedHosts` lists the `Host` headers the MCP endpoint accepts, against DNS rebinding. Empty (the default) accepts any `Host`. Locally, keep `localhost` and `127.0.0.1` in it, as `config.example.yaml` does.

`umami.apiUrl` must use `https`. Plain `http` is allowed only for `localhost`, `127.0.0.1` and `[::1]`, because the API key is sent to this URL. It must not hold credentials (`user:password@`). If Umami answers with a redirect, set `apiUrl` to the final URL. `umami.timeoutMs` (default 30000) is how long one Umami request may take. A report sends its requests 3 at a time, and under load one can take over 20 s.

`sites` lists the sites the reports cover, by the name of their folder in the context folder (for example `interledger-org`). Each has a `websiteId`, the site's website ID in Umami (Settings → Websites), an optional `displayName` that the report shows (for example `interledger.org`; without it, the site key), a `lowVolumeThreshold` (default 100), and the anomaly thresholds `anomalyThresholdPercent` (default 20) and `anomalyThresholdPoints` (default 5, for the bounce rate), each above 0. An optional `eventsTrackedSince` (`YYYY-MM-DD`) is the day the site's current event schema shipped: a 2-week block that starts before it gives event lists and rates no baseline, never a false 0. Without it, every block counts. `sites` is required: the server refuses to start without at least one site, or when a site has no folder in the context folder.

`context.directory` is the context folder: `/app/context` by default, the folder in the image. Locally, `../context`. `context.lookbackDays` (default 31) is how many days before a reporting period a dated document still belongs to its report: a newsletter can drive traffic for weeks.

`prompts.directory` is the prompts folder: `/app/prompts` by default, the folder in the image. Locally, `../prompts`.

`renderer.browserPath` is the Chrome or Chromium binary that prints the PDF: `/usr/bin/chromium` by default, the one in the image. Locally, your own Chrome (see `config.example.yaml`). `renderer.timeoutMs` (default 30000) is how long one render may take.

Logging uses [pino](https://getpino.io). It writes to stderr.

- **`logging.level`**: `DEBUG`, `INFO` (default), `WARNING` or `ERROR`. Entries below the level are dropped.
- **`logging.json`**: `false` (default) writes readable lines for a terminal. `true` writes one JSON object per line, with `severity`, `message` and `time`, the fields Google Cloud Logging reads. The Helm chart sets it to `true`.

Fields named `password`, `apiKey`, `token`, `authorization` or `x-umami-api-key` are logged as `[redacted]`.

The server authenticates to Umami with an API key only, sent as `Authorization: Bearer <key>`. Umami ignores the `x-umami-api-key` header. Use the key of a view-only Umami user.

Transports:

- **`http`**: Streamable HTTP on `http://<host>:<port>/mcp`, with a health check on `/healthz`. The health check does not call Umami, so an Umami outage does not restart the pod.
- **`stdio`**: for an MCP client that starts the server itself. Logs go to stderr, so stdout carries only MCP messages.

The MCP endpoint has no authentication yet. Keep it on `127.0.0.1` locally, and inside the cluster (the chart creates a `ClusterIP` Service and no Ingress).

## Run it locally

You need Node.js 24 or later. The image runs Node.js 26 ([`Dockerfile`](Dockerfile)), the version in [`.nvmrc`](.nvmrc).

```bash
cd analytics-reporting-mcp
npm ci
cp config.example.yaml config.yaml
cp secrets.example.yaml secrets.yaml   # then fill in the Umami API key
npm run dev                            # or: npm run build && npm start
```

A `config.yaml` copied before `sites` existed makes the server refuse to start (`sites … is required`). Copy the `sites` block from `config.example.yaml` into it. One copied before `prompts` existed fails with `Cannot read the report prompt /app/prompts/biweekly-report.md`: copy the `prompts` block too. A `prompts.directory` without `answering-questions.md` fails with `Cannot read the answer prompt …/answering-questions.md`: point it at the repository's `prompts` folder. One copied before `renderer` existed starts, but `renderReport` fails with `Cannot start the browser at /usr/bin/chromium`: copy the `renderer` block and set `browserPath` to your Chrome.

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
| `docker run --rm --memory=1g …` | See [Check the image](#check-the-image) |
| `helm unittest helm/analytics-reporting-mcp` | Chart unit tests (needs the [helm-unittest](https://github.com/helm-unittest/helm-unittest) plugin) |
| `helm lint helm/analytics-reporting-mcp -f helm/analytics-reporting-mcp/ci/minimal-values.yaml` | Chart lint |
| `docker build --build-context context=../context --build-context prompts=../prompts -t analytics-reporting-mcp .` | The image, with the context and prompts folders |

The unit tests never call Umami. They replace `fetch` with a stub, and they run MCP clients against the server in memory and over HTTP.

The PDF tests ([`test/pdf.test.ts`](test/pdf.test.ts)) drive a real browser, so the unit tests need `BROWSER_PATH`, the path of a Chrome or Chromium binary. Without it they fail and say how to set it; they never skip. CI sets it to the Chrome of `ubuntu-latest`. Locally, on macOS:

```bash
BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run check
```

Tool tests replace the browser with a fake, so only `pdf.test.ts` starts one.

### Check the image

The unit tests use your Chrome; the image uses Alpine's Chromium. To check that the image prints a PDF the way the chart runs it, build it, then render a page with its assets in a container limited to 1 GiB, with a read-only filesystem and a writable `/tmp` only, like the chart's `readOnlyRootFilesystem` and its `/tmp` volume:

```bash
docker build --build-context context=../context --build-context prompts=../prompts -t analytics-reporting-mcp .
docker run --rm --memory=1g --read-only --tmpfs /tmp --entrypoint node analytics-reporting-mcp --input-type=module -e "
  const { loadReportAssets } = await import('/app/dist/render/template/assets.js');
  const { renderPdf } = await import('/app/dist/render/pdf.js');
  const { css } = loadReportAssets();
  const page = '<!DOCTYPE html><html lang=en><head><title>Check</title><style>' + css + '</style></head><body><h1>Check ▲ ▼</h1></body></html>';
  const { pdf, pageCount } = await renderPdf(page, { browserPath: '/usr/bin/chromium', timeoutMs: 30000 });
  console.log('PDF', pdf.length, 'bytes,', pageCount, 'page');
"
```

## Code layout

```
src/
  main.ts                 # Entry point: load settings, start a transport
  settings.ts             # The only module that reads settings: the environment and the YAML files
  server.ts               # Builds an McpServer with every tool and resource
  context/                # Reads the context folder and picks the documents for a report
  resources/              # The context files as MCP resources
  prompts/                # Reads the report and answer prompts
  logger.ts               # pino logger: readable or JSON lines, to stderr
  errors.ts               # The message of any thrown value
  version.ts              # Name and version from package.json
  tools/                  # One file per MCP tool, plus shared input, result and logging helpers
  report/                 # The report data: windows, one module per section, shared list,
                          #   change, rate and anomaly arithmetic, the whole output
  render/                 # Sections schema, figure check, value formats, PDF printing
  render/template/        # The HTML page, one module per section, bar lists, pies, charts, the
                          #   escaping html tag, the asset loader
  umami/client.ts         # Requests to the Umami API, and errors that never show the API key
  umami/connection.ts     # The Umami connection check
  umami/read.ts           # One report request: retry, answer check, safe error
  umami/stats.ts          # GET /websites/:id/stats for one time range
  umami/metrics.ts        # GET /websites/:id/metrics/expanded: one row per country, path, …
  umami/eventData.ts      # GET /websites/:id/event-data/values: events per property value
  umami/eventStats.ts     # GET /websites/:id/events/stats: events and the visitors who fired them
  umami/filters.ts        # Path, event and event-property filters as query parameters
  umami/reader.ts         # Every Umami read of a report, bound to one Umami
  umami/concurrency.ts    # Caps the requests in flight
  transports/http.ts      # Streamable HTTP server, /mcp and /healthz
assets/                   # Report stylesheet, Poppins fonts (with their license) and logo, inlined at start-up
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

The [release workflow](../.github/workflows/analytics-reporting-mcp-release.yml) runs when a change to `analytics-reporting-mcp/`, `context/` or `prompts/` (or to its workflows) reaches `main`. It runs the same checks as pull requests, then computes the next version from the [conventional commits](https://www.conventionalcommits.org/) that touched these folders since the last release:

| Commits since the last release | Bump |
| --- | --- |
| Any breaking change (`feat!:` or a `BREAKING CHANGE:` footer) | major |
| Any `feat:` | minor |
| Anything else, including commits without a conventional message | patch |

The first release is `0.1.0`. Commits to other folders of the repository, including the workflows, do not count: a run started only by a workflow change releases nothing. Releases run only in the `interledger` repository, not in forks. A change to a context file is usually a `docs:` commit, so it releases a patch. A prompt change is usually one too, unless it changes what the agent sends (`feat:` or `fix:`).

**Release again:** run the workflow by hand (Actions → *analytics-reporting-mcp release* → *Run workflow*, on `main`). It releases a patch, or the bump the commits ask for if that is larger. Use it after a failed run, or to pick up a new base image.

The tag is created first, before anything is published, and creating it fails if the tag exists. So a version is published only once, from one commit, and never overwritten. A run that fails after the tag leaves that version unpublished; release again by hand to publish the next patch.

To see the next version locally: `scripts/next-version.sh auto` (or `patch`). It needs the tags (`git fetch --tags`).

## Why it is built this way

- **MCP SDK v2** (`@modelcontextprotocol/server`), the stable SDK line. It serves both the 2026-07-28 protocol and older clients.
- **YAML files for settings, environment only for their paths:** one place to read every setting, the same files locally and in the cluster (a ConfigMap and a Secret), and the secrets stay out of the config.
- **One version for image and chart:** the chart's default image tag is its `appVersion`, so a chart version always runs the code it was released with.
- **git-cliff for versioning:** it reads conventional commits and can limit them to one folder, which this repository needs, because other parts of it will be released on their own. `scripts/next-version.sh` adds the first version and the manual patch release.
- **The context and prompts in the image:** each release carries the context and prompts of its commit, so a report can be traced to the exact context and prompt it used, and the server needs no access to git at run time. The prompt ships in the same image as the tools it describes, so a release never pairs a prompt with tools of another version. The Docker build context stays `analytics-reporting-mcp/`; the context and prompts folders are named build contexts.
- **The `common` library chart** from [interledger/charts](https://github.com/interledger/charts), like other Interledger charts.
- **Baselines are the average of 2-week blocks**, not a 3- or 6-month window divided by its length. Umami counts a visitor once per window, and a visitor's ID stays the same for a calendar month. Someone who visits in two blocks of the same month is 2 visitors in the blocks but 1 in the whole window, so dividing the whole window undercounts visitors (about 5% on interledger.org in December 2026). Blocks count visitors the same way as the 2-week period, so the comparison is like for like. See the comment at the top of [`src/report/traffic.ts`](src/report/traffic.ts).
- **The tool works out the changes**, so Claude does no arithmetic and every number in the report traces back to Umami. A change on a count below `lowVolumeThreshold` is `null` and flagged, because a % of a small number is noise.
- **Anomalies are flagged in code, against both baselines**, so Claude explains changes but never decides which ones matter. A change against one baseline only is not flagged: the other baseline says it is not unusual. The thresholds (20% and 5 points by default) are a rule of thumb that is easy to explain, not a statistical test, and each site can set its own.
- **The PDF is HTML printed by Chromium** (`puppeteer-core` and the image's own Chromium). HTML and CSS are what the team already knows, and Chromium's tagged PDF output takes its structure, headings and reading order from the HTML, so the PDF is accessible without a separate layout. The cost is a larger image (Chromium and its libraries) and more memory during a render: a full 6-page report (every list at its longest) peaked at about 200 MiB in the image (measured 2026-12-23), and the chart sets a 256Mi request and a 1Gi limit, to leave room for longer reports.
- **Chromium runs without its sandbox** (`--no-sandbox`): the image runs as a user that cannot create the namespaces the sandbox needs. The sandbox guards against hostile web pages; the report page is our own template, with the LLM's text escaped, no JavaScript and no network.
- **The chart mounts a writable `/tmp`** (an `emptyDir`, at most 256Mi) on an otherwise read-only filesystem. Chromium writes its profile there, and its shared memory too: puppeteer starts it with `--disable-dev-shm-usage`, because a Kubernetes pod's `/dev/shm` is only 64Mi. Without `/tmp`, every `renderReport` fails with `Cannot start the browser`.
- **Chromium's config and cache live in `/tmp` too:** the browser starts with `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` in `/tmp`. The image's user has no home (`HOME` is `/`), and Chromium's crash handler keeps its database under the config folder. Without these, it stops with `chrome_crashpad_handler: --database is required`, and the browser stops with it.
- **No template engine:** the page is typed TypeScript functions with an escaping `html` tag. The type checker sees every figure the template uses, and no text from the LLM can become markup.
- **`renderReport` fetches the figures again** instead of taking them back from the agent. The PDF's numbers then come only from Umami, never from anything the LLM passed on. `to` is required, and the agent copies it from `getReportData`, so both calls cover the same 14 days even when a run crosses midnight UTC.
- **The template, not the LLM, formats numbers and states the flagging rule**, so the figures and the rule read the same in every report.
- **Hermes posts to Slack:** `renderReport` returns the PDF; the agent uploads it. The server holds no Slack token and has no Slack code.
- **Website IDs in `config.yaml`, not in the image:** a website ID belongs to one Umami instance (another Umami gives the site another ID), so it sits next to `umami.apiUrl`. The chart's `values.yaml` ships the defaults. The server refuses to start without a site, or when a site has no context folder, so a stale config or a typo fails before any report.
