// Section 3: where visitors came from, by visits: channels as Umami groups
// them, referring websites and UTM campaigns, each against a typical two
// weeks over the last three months.

import { z } from 'zod';
import type { UmamiReader } from '../umami/reader.js';
import { rankedListSchema, type RankedList } from './rankedList.js';
import { collectVisitsList } from './visitsList.js';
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
  referral: 'Other websites',
  email: 'Email',
  llm: 'AI assistants',
};

export const sourcesSectionSchema = z.object({
  channels: rankedListSchema.describe(
    'Every channel with visits, as Umami groups them (search, social, email, …). name is the channel for readers.',
  ),
  referrers: rankedListSchema.describe(
    'Top referring websites by visits, as domains. Direct visits have no referrer and are not listed.',
  ),
  campaigns: rankedListSchema.describe(
    'Top UTM campaigns (utm_campaign) by visits. Campaigns that differ only in case are one item, labeled in lowercase.',
  ),
});

export type SourcesSection = z.infer<typeof sourcesSectionSchema>;

export async function collectSources(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  thresholds: { lowVolumeThreshold: number },
): Promise<SourcesSection> {
  const [channels, referrers, campaigns] = await Promise.all([
    collectVisitsList(umami, websiteId, windows, 'channel', {
      ...thresholds,
      limit: SOURCES_LIMITS.channels,
      nameOf: channelName,
    }),
    collectVisitsList(umami, websiteId, windows, 'referrer', {
      ...thresholds,
      limit: SOURCES_LIMITS.referrers,
    }),
    collectVisitsList(umami, websiteId, windows, 'utmCampaign', {
      ...thresholds,
      limit: SOURCES_LIMITS.campaigns,
      mergeKey: (label) => label.toLowerCase(),
    }),
  ]);
  return { channels: withVisitsOnly(channels), referrers, campaigns };
}

function channelName(key: string): string {
  return CHANNEL_NAMES[key] ?? key;
}

// Umami may list a channel with no visits in the period: it isn't a source then.
function withVisitsOnly(list: RankedList): RankedList {
  return { ...list, items: list.items.filter((item) => item.value > 0) };
}
