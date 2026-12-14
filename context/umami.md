---
title: Umami (all sites)
description: How Umami counts visitors, and the known gaps in its data.
---

# Umami (all sites)

How Umami counts visitors, and where its data has gaps. This applies to every site on `uwa.interledger.org`. Read it before you compare visitors across periods or explain a dip.

## How visitors are counted

- **No cookies.** Umami identifies a visitor by a hash of the website, the IP address and the browser's user agent, with a salt that changes every month.
- **A visitor ID resets on the 1st of each month.** Someone who visits on 1 November and 20 November is one visitor. If they come back on 3 December, they're a new one. (`SALT_ROTATION` is unset, so Umami uses its monthly default.)
- **A new IP address or browser makes a new visitor**, even within a month: another network, a VPN, another device.
- **Visitor counts are estimates.** Ad blockers and privacy tools stop some visits from being recorded.
- **Visits and views add up across periods. Visitors don't.** A returning visitor counts once in a window, so the visitors of a long window are fewer than the sum of its parts. That's why report baselines average 2-week blocks: see `analytics-reporting-mcp/src/report/traffic.ts`.

## When tracking began

Umami returns zeros, not missing data, for days before a website was added. Report baselines average every 2-week block, empty ones included. So if tracking began inside a baseline, that baseline is too low and the change against it looks too high. The `blocks` list in `getReportData` shows each block; a block with 0 visits is before tracking began or during a gap. Say so rather than reading the change.

| Site | Tracking began (UTC) |
| --- | --- |
| interledger-org | 2024-06-10 (start of Umami's "All time" range) |

## Known data gaps

Umami recorded no events for any website during these times. A period that includes one is slightly low.

| When (UTC) | Cause | Impact |
| --- | --- | --- |
| 2026-12-09, 13:00–13:59 | Umami was upgraded to 3.5.1 and moved to a new cluster. Events between the database copy and the DNS switch were lost while the database migration ran. | About one hour of data: under 0.5% of the 2-week period ending 2026-12-13. |
