# CLAUDE.md

Guidance for Claude when working in this repo.

## Project

No More Manualytics turns a site's Umami analytics into a scheduled AI report for the Comms and Frontend teams. It uses the site's own news (the ILF newsletter for interledger.org) to explain traffic changes. Built for the ILF AI Hackathon; interledger.org first, other sites (Web Monetization, Open Payments, Rhyza) via config.

**Status:** in development. The report pipeline is built; items still open are marked _TBD_ in the README. Don't describe planned features as working.

## Pipeline

1. A Hermes cron job tells F.A.B's `analyticsbot` profile to write the report for a site.
2. It calls `getReportInstructions` (serves `prompts/biweekly-report.md`) and follows it.
3. `getReportData` reads a fixed set of figures from the Umami API, with changes worked out and anomalies flagged in code. `getReportContext` returns the context files for the site and period.
4. Claude writes the sections as JSON: prose plus references to figures by their path in the data, never numbers it typed.
5. `renderReport` fetches the figures again, checks every reference, rejects typed digits, then fills the template and prints a tagged PDF.
6. Hermes posts the PDF to `#no-more-manualytics`.

Slack questions start with `getAnswerInstructions` (serves `prompts/answering-questions.md`).

The profile, its skill and its MCP config live in `interledger/frontend-assistants`; deployment in `interledger/frontend-deploy`.

Decisions so far:
- Scheduled reports use `getReportData`, not the Umami MCP, so runs are consistent, cheap and auditable. The bot uses the Umami MCP only for Slack questions the report data doesn't cover.
- Report format: PDF, rendered by `analytics-reporting-mcp` from a template. Claude calls the tools; the template code, not Claude, places every number.
- Baselines are the average of 2-week blocks, because Umami's visitor ID resets monthly. See `analytics-reporting-mcp/src/report/traffic.ts`.

## Repository layout

```
analytics-reporting-mcp/  # MCP server for Umami data: TypeScript, Dockerfile, Helm chart (helm/)
.github/workflows/        # analytics-reporting-mcp checks (PRs) and release (main, or by hand)
prompts/         # AI prompts, shipped in the MCP image
  biweekly-report.md             # Served by getReportInstructions
  answering-questions.md         # Served by getAnswerInstructions
  interledger-org/
    newsletter-performance.md    # Newsletter brief; no tool serves it
context/         # Shipped in the MCP image, served by getReportContext
  umami.md                       # General: how Umami counts visitors, tracking start, data gaps
  interledger-org/
    intorg-analytics-guide.md    # Site-specific: event labels, properties, path grouping
    ilf-newsletter/              # One YYYY-MM.md per issue
```

Keep general Umami knowledge and site-specific knowledge apart. A new site gets its own `context/<site>/` folder, a row in the tracking table of `context/umami.md`, and an entry in `sites:` of the MCP's config (`config.example.yaml` and the Helm values): its Umami website ID and thresholds. Website IDs belong to one Umami instance, so they live next to `umami.apiUrl`, not in the image.

## Context files

- **Event schema:** read `context/interledger-org/intorg-analytics-guide.md` before touching anything that depends on event names or paths. Note that `nav` and `link` carry destinations but have no `button_` prefix. Umami stores property names hyphenated (`current-path`); the guide writes them with underscores.
- **Newsletter issues:** markdown with front matter for `sent_at` (UTC), `utm` tags and a key-dates table, followed by the issue text. Remove personal greetings.
  - Never commit HubSpot click-tracking URLs (`insights.interledger.org/e3t/...`) or unsubscribe links. They're tied to a recipient's contact record. Use real destination URLs from HubSpot's click report, or leave the CTA as plain text.
  - HubSpot tags newsletter links with `utm_source=hs_email`.

## Analysis rules (for prompts and templates)

- Never invent or estimate figures; every number must trace back to the collected data.
- Report changes over the last 2 weeks against 3- and 6-month baselines. The previous two weeks and the same two weeks last year are context, never flagged.
- Don't report % changes on small counts; flag low volume instead.
- Say "coincides with", not "caused by", when linking traffic to news.
- Visitor counts are estimates (cookieless tracking, ad blockers).

## Writing style

- American English (analyze, license, organization).
- Plain words, short sentences, no filler. Audiences are Comms and Frontend, not analysts.
- Mark undecided items as _TBD_ rather than guessing.

## Code practices

- **Clarity first.** Optimize for the next reader. Clear names over comments.
- **Small functions.** Each does one thing you can describe in one sentence. Over ~50 lines, or mixing concerns (fetching + transforming + formatting + side effects), means split it. Keep the collection, analysis, figure check and template steps in separate modules. Posting to Slack is Hermes's job: the server has no Slack code.
- **Early returns** over deep nesting.
- **No repetition.** Extract shared logic into well-named helpers.
- **Constants and config** for shared values: no magic numbers or hardcoded strings. Site-specific values the MCP uses (Umami website IDs, thresholds, path buckets) live in `sites:` of its config file, keyed like the `context/` folders, so a change happens in one place. Report-side values (channels, branding) go in `config/` if they ever land in this repo.
- **Strict typing, linting, formatting, tests and type checks**, automated where possible. Break on build, not at runtime.
- **Environment variables in one place, checked up front.** A single config module reads and validates every env variable against a schema when a run starts, and exits with a clear error listing anything missing or invalid before any API call. No other code reads the environment directly (passing it whole to a child process, as `src/render/pdf.ts` does for Chromium, is fine); it imports typed values from that module. Every variable is listed in `.env.example` with a short description, and `.env` is gitignored.
- **Handle errors and edge cases explicitly:** API failures, empty or partial data, zero-traffic periods. A run that can't verify its figures fails loudly rather than posting a report.
- **Dependencies:** actively maintained, widely used, latest stable version, and not duplicating something we already have.
- **Accessible output:** the PDF report is tagged, with headings, a reading order and alt text on every chart or image, and doesn't rely on color alone. The Slack message that carries it reads well on its own.
- **Keep the README current:** setup, env variables, workflows and scripts, how to run locally and test, and why key decisions were made.

## Git

- Conventional commits, e.g. `docs(readme): ...`, `feat(analytics-reporting-mcp): ...`.
- Commit messages set the version of `analytics-reporting-mcp`: every merge to `main` that touches the folder, `context/` or `prompts/` releases it (the image ships both). A breaking change (`!` or `BREAKING CHANGE:`) bumps major, `feat` minor, anything else patch. The image, the Helm chart and the tag `analytics-reporting-mcp-v<version>` share one version; never set a version by hand. See `analytics-reporting-mcp/README.md`.
- One PR, one idea. Keep PRs small; put refactors and formatting in separate PRs.
- Review your own diff.
- PR descriptions: a one-line summary, then **Changes** and **Notes** sections. Keep them short.

## Never

- Commit secrets or `.env` files. The Umami API key goes in the gitignored `secrets.yaml` locally, and in a Kubernetes Secret in the cluster. It must be read-only.
- Commit personal data from emails or analytics exports.
