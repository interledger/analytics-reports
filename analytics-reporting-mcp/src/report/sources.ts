// Section 3: where visitors came from, by visits: channels as Umami groups
// them, referring websites and UTM campaigns, each against a typical two
// weeks over the last three months.

import { z } from 'zod';
import type { MetricType } from '../umami/metrics.js';
import type { UmamiReader } from '../umami/reader.js';
import { rankedListSchema, type RankedList } from './rankedList.js';
import { buildVisitsList, fetchVisitsRows, type VisitsRows } from './visitsList.js';
import type { ListWindows } from './windows.js';

export const SOURCES_LIMITS = {
  channels: Number.MAX_SAFE_INTEGER,
  referrers: 5,
  campaigns: 5,
} as const;

// Umami's channel keys, named for readers. A channel not listed keeps its key.
export const CHANNEL_NAMES: Readonly<Record<string, string>> = {
  direct: 'Direct',
  organicSearch: 'Search',
  organicSocial: 'Social',
  organicVideo: 'Video',
  organicShopping: 'Shopping',
  paidAds: 'Paid ads',
  paidSearch: 'Paid search',
  paidSocial: 'Paid social',
  referral: 'Other referring websites',
  email: 'Email',
  llm: 'AI assistants',
};

export const sourcesSectionSchema = z
  .object({
    channels: rankedListSchema.describe(
      'Every channel with visits, as Umami groups them (search, social, email, …). name is the channel for readers.',
    ),
    referrers: rankedListSchema.describe(
      'Top referring websites by visits, as domains. Direct visits have no referrer and are not listed.',
    ),
    campaigns: rankedListSchema.describe(
      'Top UTM campaigns (utm_campaign) by visits. Campaigns that differ only in case are one item, labeled in lowercase.',
    ),
  })
  .describe(
    "Every list's total is all visits in the period, so each share is out of all visits: " +
      "referrers' and campaigns' shares add up to less than 100%.",
  );

export type SourcesSection = z.infer<typeof sourcesSectionSchema>;

/** Each list's rows, fetched alongside the traffic stats. */
export interface SourcesRows {
  channels: VisitsRows;
  referrers: VisitsRows;
  campaigns: VisitsRows;
}

export async function fetchSourcesRows(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
): Promise<SourcesRows> {
  const rowsOf = (type: MetricType) => fetchVisitsRows(umami, websiteId, windows, type);
  const [channels, referrers, campaigns] = await Promise.all([
    rowsOf('channel'),
    rowsOf('referrer'),
    rowsOf('utmCampaign'),
  ]);
  return { channels, referrers, campaigns };
}

// Every share is out of `totalVisits`, all visits in the period: referrers
// and campaigns cover only some visits, so their own sum would overstate it.
export function buildSources(
  rows: SourcesRows,
  totalVisits: number,
  thresholds: { lowVolumeThreshold: number },
): SourcesSection {
  const options = { ...thresholds, total: totalVisits };
  return {
    channels: withVisitsOnly(
      buildVisitsList(rows.channels, {
        ...options,
        limit: SOURCES_LIMITS.channels,
        nameOf: channelName,
      }),
    ),
    referrers: buildVisitsList(rows.referrers, { ...options, limit: SOURCES_LIMITS.referrers }),
    campaigns: buildVisitsList(rows.campaigns, {
      ...options,
      limit: SOURCES_LIMITS.campaigns,
      mergeKey: (label) => label.toLowerCase(),
    }),
  };
}

function channelName(key: string): string {
  return CHANNEL_NAMES[key] ?? key;
}

// Umami may list a channel with no visits in the period: it isn't a source then.
function withVisitsOnly(list: RankedList): RankedList {
  return { ...list, items: list.items.filter((item) => item.value > 0) };
}
