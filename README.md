# analytics-reports

Website analytics reports, delivered automatically.

No More Manualytics combines interledger.org’s Umami analytics with ILF news and announcements to generate automated AI reports on how web traffic changed and what might explain those changes.

> **Status:** In development for the ILF AI Hackathon. Some sections below describe planned work and are marked _TBD_ until decisions are made.

---

## Overview

Our interledger.org Umami analytics hold useful insights, but getting them out is manual work. It takes time and effort, means learning Umami's reports and filters, and involves clicking through multiple screens to piece the picture together. As a result, regular reporting doesn't happen, and decisions about content, community and the website are made without referencing the data we already collect.

This project automates that work. It pulls data from Umami, uses AI to analyse it and write up the findings, and posts a standardised, well-designed report to a dedicated, open Slack channel for the Comms and Frontend teams on a regular schedule.

### Architecture

**F.A.B** (Frontend Assistant Bot) is the agent in Slack. Anyone can talk to it in `#no-more-manualytics`. F.A.B is a [Hermes Agent](https://github.com/NousResearch/hermes-agent) with several profiles, one for each job. The `analyticsbot` profile answers in `#no-more-manualytics` and uses two MCP servers:

- **Umami MCP:** Umami's official MCP server. It gives direct, read-only access to the Umami data, to answer questions in the channel.
- **`analytics-reporting-mcp`:** this repo's MCP server. It serves the prompt for writing the report (`getReportInstructions`), returns the report's figures (`getReportData`), serves the [context files](#context-files) (`getReportContext`), and renders the **PDF** report from a predefined template (`renderReport`).

```mermaid
flowchart LR
    people(["Comms and Frontend teams"])

    subgraph slack["Slack"]
        channel["#no-more-manualytics"]
    end

    subgraph fab["F.A.B: Hermes Agent"]
        cron["Hermes cron"]
        profile["analyticsbot profile<br/>MCP tools only"]
    end

    llm["LLM"]
    umamiMcp["Umami MCP<br/>Umami's official server"]
    reportMcp["analytics-reporting-mcp<br/>datasets, context and report templates"]
    umami[("Umami<br/>interledger.org analytics")]

    people -- "ask questions" --> channel
    channel -- "mentions" --> profile
    cron -- "generate the report" --> profile
    profile <-->|"write the report sections"| llm
    profile -- "ad hoc questions" --> umamiMcp
    profile -- "datasets, context, report from a template" --> reportMcp
    umamiMcp --> umami
    reportMcp -- "Umami API" --> umami
    profile -- "answers, reports" --> channel
```

- **Scheduled reports:** Hermes Agent's own cron scheduler tells F.A.B to generate the predefined reports on a regular schedule. It gets each report's figures and context from `analytics-reporting-mcp`, uses the LLM to write the report's sections from them, has `analytics-reporting-mcp` fill the PDF template with the sections, and posts the PDF to the configured Slack channel.
- **Questions:** anyone in `#no-more-manualytics` can ask F.A.B about the analytics. It answers with the Umami MCP.
- **Scope:** the `analyticsbot` profile has no file, web search, browser or terminal tools. It can only use its two MCP servers. It only reads analytics, and cannot change Umami.

> _TBD:_ `getReportInstructions`, `getReportData`, `getReportContext` and `renderReport` exist. The profile doesn't use `analytics-reporting-mcp` yet: today it uses only the Umami MCP. See [Hermes cron job](#hermes-cron-job) for the job to set up.

## What the report covers

| Section | What it shows |
| --- | --- |
| **Executive summary** | The key takeaways in a few lines |
| **Anomalies** | Unusual spikes and dips, flagged and explained |
| **Trends** | The last 2 weeks compared with the last 3 and 6 months |
| **Context** | Traffic changes explained using the site's own news and announcements, such as a newsletter |

It gives insight into:

- **Community engagement:** who visits and how they interact with us
- **Content:** what's working and what isn't
- **Technical performance:** how our web components and UX are working

## How it works

Each scheduled report follows these steps. See [Architecture](#architecture) for the parts.

1. **Schedule:** a Hermes cron job tells F.A.B to generate a predefined report.
2. **Collect:** F.A.B calls `getReportInstructions` for the steps and rules of the report, then `getReportData` on `analytics-reporting-mcp`, which reads the figures from the Umami API: the 2-week period against the 3- and 6-month baselines, with the changes already worked out.
3. **Analyse:** F.A.B calls `getReportContext` for the site and period. The LLM writes the report's sections from the figures and the context, as structured data (JSON): prose, plus references to figures by their path in the `getReportData` output (for example `traffic.changes.visitors.threeMonths`). It never types a number itself.
4. **Check:** the LLM passes the sections to `renderReport` with the same site and last day. It fetches the figures again from Umami and checks every figure reference against them: each must lead to a value that is not `null`, the text holds no typed digit, and every flagged metric, and only those, is explained. A rejection lists every problem and goes back to the LLM, which fixes it in the same run (at most three calls).
5. **Write up:** `renderReport` fills the predefined template with the sections and the numbers from the data, prints it as a tagged **PDF** with Chromium, and returns it.
6. **Deliver:** F.A.B posts the PDF to the configured Slack channel, where anyone can follow it.

> _TBD:_ `renderReport` returns the PDF as an embedded resource in the tool result. Confirm on the first run that Hermes uploads it to Slack.

### Hermes cron job

The cron job's prompt names the site and the channel; everything else comes from `getReportInstructions`. For the owner of the F.A.B Hermes Agent, the job of the `analyticsbot` profile:

```text
Write the biweekly traffic report for the site interledger-org and post it to #no-more-manualytics.
Start by calling getReportInstructions on analytics-reporting-mcp, then follow those instructions exactly.
```

> _TBD:_ the schedule. `getReportData` covers the 14 days ending yesterday, so a run on a Monday reports two full weeks, Monday to Sunday.

The datasets and the report templates live in this repo, in `analytics-reporting-mcp`, so changes to them are version-controlled and reviewed like any other code.

## Context files

The `context/` folder holds background the AI needs to read the data correctly. Raw Umami numbers don't explain themselves, so these files tell the analysis what the data means.

`analytics-reporting-mcp` carries the folder in its image and serves it to F.A.B: each file is an MCP resource, and the `getReportContext` tool returns the files for one site and reporting period. A change to the folder releases a new version of the server, and the frontend environment picks it up automatically. A file whose frontmatter is not valid fails the pull request's checks. See [the server's README](analytics-reporting-mcp/README.md#resources).

### Umami event schema

[`context/interledger-org/intorg-analytics-guide.md`](context/interledger-org/intorg-analytics-guide.md) describes how interledger.org tracks clicks and other interactions in Umami. It covers:

- **Event names:** the small set of labels (`button_cta`, `button_card`, `nav`, `toggle`, `link` and so on) and what each one covers
- **Event properties:** the fields sent with every event, such as `base_component`, `current_path` and `destination_section`
- **Path grouping:** how page and link URLs are simplified into groups like `blog` or `grant`, with examples
- **Trade-offs:** what the schema makes easy to answer, and what it can't answer (for example, filtering by destination)

Why it's useful:

- **For the AI analysis:** it can only explain event data if it knows what the event names and properties mean. This file gives it that reference, so it doesn't guess what an event means or misread a grouped path.
- **For collaborators:** read it before working on prompts or report sections about engagement or component performance. It explains why event data looks the way it does, and which questions the data can and can't answer.

The schema mirrors the tracking implemented on interledger.org. If the site's tracking changes, update this file to match, or the reports will misread the new events.

### ILF newsletter

[`context/interledger-org/ilf-newsletter/`](context/interledger-org/ilf-newsletter/) holds one Markdown file per monthly ILF newsletter, named by issue (`2026-11.md`). Each file has:

- **Frontmatter:** when the issue was sent, the platform, and the UTM tags HubSpot adds to its links (`utm_source: hs_email`, `utm_medium: email` and the campaign name)
- **Key dates:** a table of the events, deadlines and launches the issue promotes
- **The issue's content:** grants, community and grantee updates, blog posts and upcoming events

Why it's useful:

- **For the AI analysis:** it explains *why* traffic changed, not just *that* it changed. A spike on a grant page the day after the newsletter promoted that grant has a clear cause. The send date and UTM tags let the analysis link newsletter clicks in Umami to a specific issue, and the key dates explain traffic around deadlines and events.
- **For collaborators:** it shows what the ILF was promoting in each period, so you can check whether a change in the report lines up with a campaign.

To add an issue, create a new file named `YYYY-MM.md` and follow the structure of the existing one. Note that `links_captured: false` means the issue's CTA destinations aren't recorded, because HubSpot hides them behind click-tracking redirects.

## Reusing it for other sites

The project is built for interledger.org first, but it's designed so other sites, such as Rhyza, Web Monetization and Open Payments, can use it with simple config changes.

To add a site, create its `context/<site>/` folder and add it to `sites:` in the MCP's config (`analytics-reporting-mcp/config.example.yaml` and the Helm values) with its Umami website ID. The server refuses to start when a site has no context folder.

See the server's [Configuration](analytics-reporting-mcp/README.md#configuration) for every site setting, and [`config.example.yaml`](analytics-reporting-mcp/config.example.yaml) for a commented example.

## Repository structure

```
analytics-reports/
├── .github/workflows/        # CI and releases of analytics-reporting-mcp
├── analytics-reporting-mcp/  # MCP server for Umami data (TypeScript, Docker image, Helm chart)
├── config/     # Report-side site settings (branding, recipients), if they land here. Not built
├── prompts/    # AI prompts. The MCP image ships the folder; getReportInstructions serves biweekly-report.md
├── context/    # Context sources, e.g. the ILF newsletter
│   └── interledger-org/
│       ├── ilf-newsletter/         # One file per monthly ILF newsletter
│       └── intorg-analytics-guide.md   # How Umami events are named and grouped
├── docs/       # Team playbook, report questions, cost tracking
└── README.md
```

> This is the planned structure and may change as the project develops.

## Getting started

The pipeline has three parts. Set them up in this order:

1. **Run the server locally** to try it: see [Run it locally](analytics-reporting-mcp/README.md#run-it-locally). You need Node.js 24 or later, a read-only Umami API key and Chrome or Chromium. Add it to Claude Code and ask Claude to follow `getReportInstructions`, to get a PDF without Slack.
2. **Deploy the server** with its Helm chart: see [Deploy with Helm](analytics-reporting-mcp/README.md#deploy-with-helm). Each release publishes the image and the chart.
3. **Schedule the report in Hermes:** add the server to the `analyticsbot` profile and create the cron job in [Hermes cron job](#hermes-cron-job).

### Analytics reporting MCP server

[`analytics-reporting-mcp/`](analytics-reporting-mcp/) is a TypeScript MCP server that pulls the report's figures from the Umami API and renders the PDF report from a predefined template. It has six tools:

- **`getReportInstructions`:** the prompt for writing the biweekly report
- **`getReportData`:** the figures of the biweekly report for a site (so far its `traffic`, `sources`, `topPages`, `clicks` and `audience` sections)
- **`getReportContext`:** the context files for a site and reporting period
- **`renderReport`:** checks the report's sections against the figures and returns the report as a PDF
- **`isUmamiConnected`:** checks that Umami can be reached and accepts the credentials
- **`getVersion`:** the server version

It also serves every context file as an MCP resource. It is configured with YAML files and ships as a Docker image and a Helm chart.

Every merge to `main` that changes the folder, `context/` or `prompts/` releases a new version. The version comes from the conventional commits (`feat:` bumps the minor version, `fix:` and other changes the patch version, a breaking change the major version), and the image and the chart always share it. The release workflow can also be run by hand to release a patch.

See [its README](analytics-reporting-mcp/README.md) to run it locally, test it, deploy it, and for how releases work.

### Prerequisites

- Access to Umami for the site you're reporting on
- An Umami API key with read-only access
- A Claude API key
- Access to post to the report's Slack channel

## Cost awareness

We track what this project costs to build and to run. The cost report covers:

- **Build cost:** AI and tool spend to get the project live
- **Running cost:** estimated cost per report, per month and per additional site

See `docs/` for the cost report and the guide on how to track spend.

## How we used AI

AI supports every stage of this project: planning, development, DevOps, writing the reports, and preparing the project brief and presentation. We're recording what worked and what didn't in the team playbook in `docs/`.

## Team

- Sarah Jones
- Anca Matei
- Stephan Butler

## Licence

> _TBD_
