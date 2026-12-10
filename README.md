# analytics-reports

Website analytics reports, delivered automatically.

No More Manualytics combines interledger.org’s Umami analytics with ILF news and announcements to generate automated AI reports on how web traffic changed and what might explain those changes.

> **Status:** In development for the ILF AI Hackathon. Some sections below describe planned work and are marked _TBD_ until decisions are made.

---

## Overview

Our interledger.org Umami analytics hold useful insights, but getting them out is manual work. It takes time and effort, means learning Umami's reports and filters, and involves clicking through multiple screens to piece the picture together. As a result, regular reporting doesn't happen, and decisions about content, community and the website are made without referencing the data we already collect.

This project automates that work. It pulls data from Umami, uses AI to analyse it and write up the findings, and delivers a concise report on a regular schedule.



## What the report covers

| Section | What it shows |
| --- | --- |
| **Executive summary** | The key takeaways in a few lines |
| **Anomalies** | Unusual spikes, dips and changes, flagged and explained |
| **Performance and comparisons** | The last 2 weeks compared with the last 3 and 6 months |

It gives insight into:

- **Community engagement:** who visits and how they interact with us
- **Content:** what's working and what isn't
- **Technical performance:** how our web components and UX are working

**Context-aware:** using the ILF newsletter to explain traffic changes.

## How it works

```
Umami analytics ──┐
                  ├──► AI analysis ──► Report ──► Delivery to Comms and Frontend
ILF newsletter ───┘
(context)
```

1. **Collect:** pull metrics for the reporting periods from the Umami API
2. **Add context:** load recent ILF activity (e.g. the newsletter)
3. **Analyse and write:** the AI compares periods, spots anomalies and writes the report
4. **Check:** confirm that every figure in the report matches the source data
5. **Deliver:** send the report on a schedule

> _TBD:_ the delivery method (email, Slack, web page or chatbot) and scheduling approach are being decided. See WEB-200 in Linear.

## Context files

The `context/` folder holds background the AI needs to read the data correctly. Raw Umami numbers don't explain themselves, so these files tell the analysis what the data means.

### Umami event schema

[`context/interledger-org/umami-event-schema.md`](context/interledger-org/umami-event-schema.md) describes how interledger.org tracks clicks and other interactions in Umami. It covers:

- **Event names:** the small set of labels (`button_cta`, `button_card`, `nav`, `toggle`, `link` and so on) and what each one covers
- **Event properties:** the fields sent with every event, such as `base_component`, `current_path` and `destination_section`
- **Path grouping:** how page and link URLs are simplified into groups like `blog` or `grant`, with examples
- **Trade-offs:** what the schema makes easy to answer, and what it can't answer (for example, filtering by destination)

Why it's useful:

- **For the AI analysis:** it can only explain event data if it knows what the event names and properties mean. This file gives it that reference, so it doesn't guess what an event means or misread a grouped path.
- **For collaborators:** read it before working on prompts or report sections about engagement or component performance. It explains why event data looks the way it does, and which questions the data can and can't answer.

The schema mirrors the tracking implemented on interledger.org. If the site's tracking changes, update this file to match, or the reports will misread the new events.

## Reusing it for other sites

The project is built for interledger.org first, but it's designed so other sites, such as Web Monetization and Open Payments, can use it with simple config changes.

To add a site, create a config file in `config/` with the site's Umami details, branding and report recipients.

> _TBD:_ config format and an example file will be added once the build approach is agreed.

## Repository structure

```
analytics-reports/
├── config/     # Site configs (interledger.org first)
├── prompts/    # AI prompts and report templates
├── context/    # Context sources, e.g. the ILF newsletter
│   └── interledger-org/
│       └── umami-event-schema.md   # How Umami events are named and grouped
├── docs/       # Team playbook, report questions, cost tracking
└── README.md
```

> This is the planned structure and may change as the project develops.

## Getting started

> _TBD:_ setup and run instructions will be added once the tech stack is chosen.

### Prerequisites

- Access to Umami for the site you're reporting on
- An Umami API key with read-only access
- An LLM API key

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
