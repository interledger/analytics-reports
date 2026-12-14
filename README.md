# analytics-reports

Website analytics reports, delivered automatically.

No More Manualytics combines interledger.org’s Umami analytics with ILF news and announcements to generate automated AI reports on how web traffic changed and what might explain those changes.

> **Status:** In development for the ILF AI Hackathon. Some sections below describe planned work and are marked _TBD_ until decisions are made.

---

## Overview

Our interledger.org Umami analytics hold useful insights, but getting them out is manual work. It takes time and effort, means learning Umami's reports and filters, and involves clicking through multiple screens to piece the picture together. As a result, regular reporting doesn't happen, and decisions about content, community and the website are made without referencing the data we already collect.

This project automates that work. It pulls data from Umami, uses AI to analyse it and write up the findings, and posts a standardised, well-designed report to a dedicated, open Slack channel for the Comms and Frontend teams on a regular schedule.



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

```
Cron ──► Collection script ──► Hermes Agent ──► Claude ──► Report template ──► Slack channel
         (Umami API)           (orchestrates)   (JSON)     (filled in)
                                    ▲
                     context/ (newsletter, event schema)
```

1. **Schedule:** a cron job triggers each run.
2. **Collect:** a collection script pulls the latest data for the reporting periods from the Umami API.
3. **Analyse:** Hermes Agent orchestrates the run. It sends the data, with the context files, to Claude, which analyses it and returns the findings as a structured JSON object.
4. **Check:** confirm that every figure in the report matches the source data
5. **Write up:** the agent fills in a consistently defined report template with the findings.
6. **Deliver:** the finished report is posted to a dedicated Slack channel, where anyone can follow it.

The collection script and the report template live in this repo, so changes to them are version-controlled and reviewed like any other code.

## Context files

The `context/` folder holds background the AI needs to read the data correctly. Raw Umami numbers don't explain themselves, so these files tell the analysis what the data means.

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

To add a site, create a config file in `config/` with the site's Umami details, branding and report recipients.

> _TBD:_ config format and an example file will be added once the build approach is agreed.

## Repository structure

```
analytics-reports/
├── .github/workflows/        # CI and releases of analytics-reporting-mcp
├── analytics-reporting-mcp/  # MCP server for Umami data (TypeScript, Docker image, Helm chart)
├── config/     # Site configs (interledger.org first)
├── prompts/    # AI prompts and report templates
├── context/    # Context sources, e.g. the ILF newsletter
│   └── interledger-org/
│       ├── ilf-newsletter/         # One file per monthly ILF newsletter
│       └── intorg-analytics-guide.md   # How Umami events are named and grouped
├── docs/       # Team playbook, report questions, cost tracking
└── README.md
```

> This is the planned structure and may change as the project develops.

## Getting started

> _TBD:_ setup and run instructions for the full report pipeline will be added once the tech stack is chosen.

### Analytics reporting MCP server

[`analytics-reporting-mcp/`](analytics-reporting-mcp/) is a TypeScript MCP server that will pull predefined datasets from the Umami API for the reports. Today it is a skeleton with two tools: `isUmamiConnected` checks that Umami can be reached and accepts the credentials, and `getVersion` returns the server version. It is configured with YAML files and ships as a Docker image and a Helm chart.

Every merge to `main` that changes the folder releases a new version. The version comes from the conventional commits (`feat:` bumps the minor version, `fix:` and other changes the patch version, a breaking change the major version), and the image and the chart always share it. The release workflow can also be run by hand to release a patch.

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
