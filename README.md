# analytics-reports

Website analytics reports, delivered automatically.

No More Manualytics combines interledger.org’s Umami analytics with ILF news and announcements to generate automated AI reports on how web traffic changed and what might explain those changes.

> **Status:** In development for the ILF AI Hackathon. Undecided items are marked _TBD_.

---

## Overview

Our interledger.org Umami analytics hold useful insights, but getting them out is manual work. It takes time and effort, means learning Umami's reports and filters, and involves clicking through multiple screens to piece the picture together. As a result, regular reporting doesn't happen, and decisions about content, community and the website are made without referencing the data we already collect.

This project automates that work. It pulls data from Umami, uses AI to analyze it and write up the findings, and posts a standardized, well-designed report to a dedicated, open Slack channel for the Comms and Frontend teams on a regular schedule.

### Architecture

**F.A.B** (Frontend Assistant Bot) is the agent in Slack. Anyone can talk to it in `#no-more-manualytics`. F.A.B is a [Hermes Agent](https://github.com/NousResearch/hermes-agent) with several profiles, one for each job. The `analyticsbot` profile answers in `#no-more-manualytics` and uses two MCP servers:

- **`analytics-reporting-mcp`:** this repo's MCP server. It serves the instructions for writing the report and for answering questions, the report's figures, the [context files](#context-files), and renders the **PDF** report from a predefined template. See [its README](analytics-reporting-mcp/README.md#tools) for the tools.
- **Umami MCP:** Umami's official MCP server. It gives direct, read-only access to the Umami data, for questions the report's figures don't cover.

#### The big picture

```mermaid
flowchart LR
    people(["Comms and Frontend teams"])
    slack["Slack<br/>#no-more-manualytics"]
    fab["F.A.B<br/>AI assistant"]
    umami[("Umami<br/>website analytics")]

    people <--> slack
    slack <--> fab
    fab -- "reads only" --> umami
```

**Scope:** F.A.B only reads analytics and cannot change Umami. The `analyticsbot` profile has no file, web search, browser or terminal tools: it can only use its two MCP servers.

#### Scheduled reports

```mermaid
flowchart LR
    schedule(["On a schedule"])
    collect["F.A.B gets figures<br/>and site news"]
    write["AI writes<br/>the findings"]
    check["Numbers checked,<br/>PDF made"]
    post(["Posted in Slack"])

    schedule --> collect --> write --> check --> post
```

A Hermes cron job tells F.A.B to write a report. See [How it works](#how-it-works).

#### Questions

```mermaid
flowchart LR
    ask(["Question in Slack"])
    fab["F.A.B"]
    report["Report figures<br/>and context"]
    direct["Umami, directly"]
    answer(["Answer in Slack"])

    ask --> fab
    fab --> report --> answer
    fab -. "if the report<br/>doesn't cover it" .-> direct --> answer
```

Anyone in `#no-more-manualytics` can ask F.A.B about the analytics. It calls `getAnswerInstructions` first and follows it: it reads the context from `analytics-reporting-mcp`, then takes the figures from `getReportData` for a report period, or the Umami MCP for anything else.

The profile, its instructions and its `analytics-reporting` skill live in [interledger/frontend-assistants](https://github.com/interledger/frontend-assistants). F.A.B, Umami and `analytics-reporting-mcp` run in the frontend team's environment, deployed from [interledger/frontend-deploy](https://github.com/interledger/frontend-deploy).

## What the report covers

A PDF for the 14 days ending yesterday (UTC):

| Section | What it shows |
| --- | --- |
| **Summary** | The key takeaways in a few bullets |
| **Key figures** | A tile per metric (visitors, visits, views, bounce rate, visit duration) with its change against a typical two weeks over the last 3 and 6 months, and for context against the previous two weeks and the same two weeks last year |
| **Unusual changes** | Changes the server flags as large against both the 3- and 6-month baselines, each explained with the site's news it coincides with |
| **Visitors over six months** | A chart of visitors per two weeks |
| **Top pages** | The 10 most viewed pages |
| **Where visitors came from** | Channels, referring websites and UTM campaigns |
| **Audience** | Top countries and browser languages |
| **Clicks out and conversions** | Where clicks to other sites go and which page sections they come from, plus the grant, newsletter and contact conversion rates |
| **About the figures** | What a reader needs to read the figures fairly |
| **How to read this report** | Fixed text: the flagging rule with the site's thresholds, low volume, lists and rates |

It gives insight into:

- **Community engagement:** who visits, where they come from, and how they interact with us
- **Content:** what's working and what isn't
- **Technical performance:** how our web components and UX are working. _TBD:_ not covered yet

## How it works

Each scheduled report follows these steps:

1. **Schedule:** a Hermes cron job tells F.A.B to write the report for a site and post it to a channel.
2. **Instructions:** F.A.B calls `getReportInstructions` and follows the steps it returns.
3. **Collect:** `getReportData` reads the figures from the Umami API, with the changes already worked out and unusual changes flagged.
4. **Context:** `getReportContext` returns the context files for the site and the period.
5. **Write:** the LLM writes the report's sections as JSON: prose, plus references to figures by their path in the data (for example `{{traffic.changes.visitors.threeMonths.percentChange}}`). It never types a number.
6. **Check and render:** `renderReport` fetches the figures again and checks every reference against them. A rejection goes back to the LLM, which fixes it (at most three calls). Then it fills the template and prints a tagged **PDF**. See [Report PDF](analytics-reporting-mcp/README.md#report-pdf).
7. **Deliver:** `renderReport` returns the PDF as an embedded resource in the tool result, and Hermes uploads it to the channel, where anyone can follow it.

### Schedule a report

Ask F.A.B in `#no-more-manualytics`. It creates the Hermes cron job with its own cron tools, and can list, change, pause or delete jobs the same way. The job's prompt names only the report, the site and the channel. The instructions come from `getReportInstructions` when the job runs, so they stay current. For example:

```text
Every <schedule>, write the biweekly traffic report for interledger-org and post it to #no-more-manualytics.
```

> _TBD:_ the schedule. `getReportData` covers the 14 days ending yesterday, so a run on a Monday reports two full weeks, Monday to Sunday.

## Context files

The `context/` folder holds the background the AI needs to read the data correctly. Raw Umami numbers don't explain themselves, so these files tell the analysis what the data means. `analytics-reporting-mcp` ships the folder in its image and serves it (see [Resources](analytics-reporting-mcp/README.md#resources)).

| File | What it holds |
| --- | --- |
| [`context/umami.md`](context/umami.md) | For every site: how Umami counts visitors, when each site's tracking began, and known gaps in the data |
| [`context/interledger-org/intorg-analytics-guide.md`](context/interledger-org/intorg-analytics-guide.md) | interledger.org's structure, the September 2026 relaunch, data quirks, and the event schema: event names, properties and path grouping |
| [`context/interledger-org/ilf-newsletter/`](context/interledger-org/ilf-newsletter/) | One file per monthly ILF newsletter: send date, UTM tags, key dates and the issue's text. It lets the analysis say a change coincides with what the ILF promoted |

Read the analytics guide before you work on anything that depends on event names or paths. It mirrors the tracking on interledger.org: if the site's tracking changes, update it, or the reports will misread the new events.

### Add a newsletter issue

Create `context/interledger-org/ilf-newsletter/YYYY-MM.md` and follow the structure of an existing issue. `sent_at` is in UTC.

- Remove personal greetings.
- Never commit HubSpot click-tracking URLs (`insights.interledger.org/e3t/...`) or unsubscribe links: they are tied to a recipient's contact record. Use the real destination from HubSpot's click report, or leave the CTA as plain text.
- `links_captured: false` means the issue's CTA destinations aren't recorded.

A file whose frontmatter is not valid fails the pull request's checks.

## Prompts

| File | What it is |
| --- | --- |
| [`prompts/biweekly-report.md`](prompts/biweekly-report.md) | The instructions for writing the biweekly report. `getReportInstructions` serves it |
| [`prompts/answering-questions.md`](prompts/answering-questions.md) | The instructions for answering a question in Slack. `getAnswerInstructions` serves it |
| [`prompts/interledger-org/newsletter-performance.md`](prompts/interledger-org/newsletter-performance.md) | A brief on how one newsletter issue performed, from Umami's journey report. No tool serves it. _TBD:_ how it is run |

## Reusing it for other sites

The project is built for interledger.org first, but it's designed so other sites, such as Rhyza, Web Monetization and Open Payments, can use it with config changes:

1. Create the site's `context/<site>/` folder.
2. Add a row for the site to the tracking table in [`context/umami.md`](context/umami.md).
3. Add the site to `sites:` in the server's config ([`config.example.yaml`](analytics-reporting-mcp/config.example.yaml) and the Helm values), with its Umami website ID and thresholds. See [Configuration](analytics-reporting-mcp/README.md#configuration).

The server refuses to start when a site has no context folder.

## Repository structure

```
analytics-reports/
├── .github/workflows/        # Checks and releases of analytics-reporting-mcp
├── analytics-reporting-mcp/  # The MCP server: TypeScript, Docker image, Helm chart
├── context/                  # Context files, shipped in the server's image
│   ├── umami.md
│   └── interledger-org/
│       ├── intorg-analytics-guide.md
│       └── ilf-newsletter/   # One file per monthly ILF newsletter
├── prompts/                  # AI prompts, shipped in the server's image
├── CLAUDE.md                 # Rules for AI assistants and code review
└── README.md
```

## Getting started

1. **Run the server locally** to try it: see [Run it locally](analytics-reporting-mcp/README.md#run-it-locally). You need Node.js 24 or later, a read-only Umami API key and Chrome or Chromium. Add it to Claude Code and ask Claude to follow `getReportInstructions`, to get a PDF without Slack.
2. **Deploy the server** with its Helm chart: see [Deploy with Helm](analytics-reporting-mcp/README.md#deploy-with-helm). The frontend environment runs it from [interledger/frontend-deploy](https://github.com/interledger/frontend-deploy), where Renovate merges each new release.
3. **Schedule the report:** see [Schedule a report](#schedule-a-report).

Every merge to `main` that changes `analytics-reporting-mcp/`, `context/` or `prompts/` releases a new version of the server. See [Releases](analytics-reporting-mcp/README.md#releases). Conventions for commits and code are in [`CLAUDE.md`](CLAUDE.md).

## Cost awareness

We track what this project costs to build and to run:

- **Build cost:** AI and tool spend to get the project live
- **Running cost:** estimated cost per report, per month and per additional site

> _TBD:_ where the cost report lives.

## How we used AI

AI supports every stage of this project: planning, development, DevOps, writing the reports, and preparing the project brief and presentation.

> _TBD:_ where we record what worked and what didn't.

## Team

- Sarah Jones
- Anca Matei
- Stephan Butler

## License

> _TBD_
