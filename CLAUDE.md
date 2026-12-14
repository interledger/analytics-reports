# CLAUDE.md

Guidance for Claude when working in this repo.

## Project

No More Manualytics turns a site's Umami analytics into a scheduled AI report for the Comms and Frontend teams. It uses the site's own news (the ILF newsletter for interledger.org) to explain traffic changes. Built for the ILF AI Hackathon; interledger.org first, other sites (Web Monetization, Open Payments, Rhyza) via config.

**Status:** planning. The README describes intended behavior; most of it isn't built yet. Don't describe planned features as working.

## Planned pipeline

1. Cron starts each run.
2. A collection script pulls a fixed set of metrics from the Umami API.
3. Hermes Agent sends the data and context files to Claude, which returns structured JSON.
4. Every figure is checked against the source data.
5. The agent fills in the report template.
6. The report is posted to a dedicated, open Slack channel.

Decisions so far:
- Scheduled reports use the collection script, not an Umami MCP server, so runs are consistent, cheap and auditable. MCP is a possible later addition for answering follow-up questions in Slack (stretch goal).
- The collection script and report template live in this repo.

## Repository layout

```
analytics-reporting-mcp/  # MCP server for Umami data: TypeScript, Dockerfile, Helm chart (helm/)
.github/workflows/        # analytics-reporting-mcp checks (PRs) and release (main, or by hand)
config/          # One config per site: Umami details, branding, recipients
prompts/         # AI prompts and report templates
context/
  umami.md                       # General: Umami metrics and analysis rules (planned)
  interledger-org/
    intorg-analytics-guide.md        # Site-specific: event labels, properties, path grouping
  ilf-newsletter/                # One YYYY-MM.md per issue
docs/            # Team playbook, report questions, cost tracking
```

Keep general Umami knowledge and site-specific knowledge apart. A new site gets its own `context/<site>/` folder and `config/` file.

## Context files

- **Event schema:** read `context/interledger-org/intorg-analytics-guide.md` before touching anything that depends on event names or paths. Note that `nav` and `link` carry destinations but have no `button_` prefix.
- **Newsletter issues:** markdown with front matter for `sent_at` (UTC), `utm` tags and a key-dates table, followed by the issue text. Remove personal greetings.
  - Never commit HubSpot click-tracking URLs (`insights.interledger.org/e3t/...`) or unsubscribe links. They're tied to a recipient's contact record. Use real destination URLs from HubSpot's click report, or leave the CTA as plain text.
  - HubSpot tags newsletter links with `utm_source=hs_email`.

## Analysis rules (for prompts and templates)

- Never invent or estimate figures; every number must trace back to the collected data.
- Report changes over the last 2 weeks against 3- and 6-month baselines.
- Don't report % changes on small counts; flag low volume instead.
- Say "coincides with", not "caused by", when linking traffic to news.
- Visitor counts are estimates (cookieless tracking, ad blockers).

## Writing style

- American English (analyze, license, organization).
- Plain words, short sentences, no filler. Audiences are Comms and Frontend, not analysts.
- Mark undecided items as _TBD_ rather than guessing.

## Code practices

- **Clarity first.** Optimize for the next reader. Clear names over comments.
- **Small functions.** Each does one thing you can describe in one sentence. Over ~50 lines, or mixing concerns (fetching + transforming + formatting + side effects), means split it. Keep the collection, analysis, figure check, template and Slack steps in separate modules.
- **Early returns** over deep nesting.
- **No repetition.** Extract shared logic into well-named helpers.
- **Constants and config** for shared values: no magic numbers or hardcoded strings. Site-specific values (Umami IDs, channels, path buckets, thresholds) live in `config/`, so a change happens in one place.
- **Strict typing, linting, formatting, tests and type checks**, automated where possible. Break on build, not at runtime.
- **Environment variables in one place, checked up front.** A single config module reads and validates every env variable against a schema when a run starts, and exits with a clear error listing anything missing or invalid before any API call. No other code reads the environment directly; it imports typed values from that module. Every variable is listed in `.env.example` with a short description, and `.env` is gitignored.
- **Handle errors and edge cases explicitly:** API failures, empty or partial data, zero-traffic periods. A run that can't verify its figures fails loudly rather than posting a report.
- **Dependencies:** actively maintained, widely used, latest stable version, and not duplicating something we already have.
- **Accessible output:** the report reads well in Slack without relying on color alone; any charts or images have alt text.
- **Keep the README current:** setup, env variables, workflows and scripts, how to run locally and test, and why key decisions were made.

## Git

- Conventional commits, e.g. `docs(readme): ...`, `feat(collector): ...`.
- Commit messages set the version of `analytics-reporting-mcp`: every merge to `main` that touches the folder releases it. A breaking change (`!` or `BREAKING CHANGE:`) bumps major, `feat` minor, anything else patch. The image, the Helm chart and the tag `analytics-reporting-mcp-v<version>` share one version; never set a version by hand. See `analytics-reporting-mcp/README.md`.
- One PR, one idea. Keep PRs small; put refactors and formatting in separate PRs.
- Review your own diff.
- PR descriptions: a one-line summary, then **Changes** and **Notes** sections. Keep them short.

## Never

- Commit secrets or `.env` files. API keys go in environment variables. The Umami key must be read-only.
- Commit personal data from emails or analytics exports.
