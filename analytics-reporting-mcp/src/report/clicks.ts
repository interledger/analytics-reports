// Section 5: clicks out to other sites, by destination and by the section of
// the page they came from, and three conversion steps as rates. Every count
// is an event, so blocks before the site tracked events give no baseline.
//
// Property names are as Umami stores them, hyphenated (current-path), not as
// the site's analytics guide writes them (current_path).

import { z } from 'zod';
import type { EventValueRow, EventValuesQuery } from '../umami/eventData.js';
import type { UmamiFilters } from '../umami/filters.js';
import type { UmamiReader } from '../umami/reader.js';
import { collectAcrossBlocks } from './acrossBlocks.js';
import { PERCENT, roundToTenth } from './change.js';
import {
  buildRankedList,
  rankedListSchema,
  type BlockRows,
  type RankedList,
} from './rankedList.js';
import { collectRate, rateSchema, type RateDefinition } from './rates.js';
import { windowTimeRange, type DateWindow, type ListWindows } from './windows.js';

export const CLICKS_LIMIT = 5;

// The site's external buckets (destination-path), named for readers. A bucket
// not listed keeps its key.
export const EXTERNAL_NAMES: Readonly<Record<string, string>> = {
  tito: 'Tito',
  submittable: 'Submittable',
  github: 'GitHub',
  webmonetization: 'Web Monetization',
  openpayments: 'Open Payments',
  rafiki: 'Rafiki',
  learn_interledger: 'Learn Interledger',
  community_interledger: 'Interledger Community',
  wallet: 'Interledger Wallet',
  slack: 'Slack',
  x: 'X',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
  mastodon: 'Mastodon',
  podcast_interledger: 'Interledger Podcast',
  eventtia: 'Eventtia',
  hubspot: 'HubSpot',
  google: 'Google',
  other_external: 'Other sites',
};

// Grouped page paths (current-path) that aren't a path segment. Every other
// one is the first segment of the path, such as grant or blog, and keeps it.
const SECTION_NAMES: Readonly<Record<string, string>> = {
  foundation_home: 'Home page',
  summit_home: 'Summit home page',
  hackathon_home: 'Hackathon home page',
};

const EXTERNAL_CLICKS: UmamiFilters = {
  eventProperties: [{ name: 'destination-section', value: 'external' }],
};

// Submit on the newsletter page, in English or Spanish. A visitor who
// submits on both pages counts twice: rare enough to accept.
const subscribeSubmit = (linkText: string): UmamiFilters => ({
  event: 'button_form',
  eventProperties: [
    { name: 'current-path', value: 'subscribe' },
    { name: 'link-text', value: linkText },
  ],
});

export const RATE_DEFINITIONS: {
  grant: RateDefinition;
  newsletter: RateDefinition;
  contact: RateDefinition;
} = {
  // Clicks to Submittable from a grant page, over visitors to /grant/ and /es/grant/.
  grant: {
    clickedFilters: [
      {
        eventProperties: [
          { name: 'destination-path', value: 'submittable' },
          { name: 'current-path', value: 'grant' },
        ],
      },
    ],
    visitedFilters: { path: 'c./grant/' },
  },
  // The form has several steps: only Subscribe (Suscribirse) submits it.
  newsletter: {
    clickedFilters: [subscribeSubmit('Subscribe'), subscribeSubmit('Suscribirse')],
    visitedFilters: { path: 'c./subscribe/' },
  },
  // Submit is the contact page's only button_form.
  contact: {
    clickedFilters: [
      { event: 'button_form', eventProperties: [{ name: 'current-path', value: 'contact' }] },
    ],
    visitedFilters: { path: 'c./contact/' },
  },
};

const remainderSchema = z
  .object({
    value: z.number().describe('total − the sum of the top items. Never negative.'),
    sharePercent: z
      .number()
      .nullable()
      .describe('value ÷ total × 100, 1 decimal. Null when the total is 0.'),
  })
  .describe(
    'The clicks outside the top items. Readers see it as "All other destinations" (destinations) ' +
      'or "All other sections" (bySection): cite it by that name.',
  );

const clicksListSchema = rankedListSchema.extend({ other: remainderSchema });

export type ClicksList = z.infer<typeof clicksListSchema>;

export const clicksSectionSchema = z.object({
  destinations: clicksListSchema.describe(
    "Top destinations of clicks out to other sites, by clicks (events). Destinations are the site's buckets " +
      '(Submittable, GitHub, …); "Other sites" is every domain without one. total is all clicks out.',
  ),
  bySection: clicksListSchema.describe(
    'Clicks out to other sites by the section of the page they came from (the first path segment, ' +
      'such as grant or blog; English and Spanish together). total is all clicks out.',
  ),
  rates: z
    .object({
      grant: rateSchema.describe(
        'Grant pages → Submittable: visitors who clicked to Submittable from a grant page ÷ visitors to grant pages.',
      ),
      newsletter: rateSchema.describe(
        'Newsletter page submit clicks ÷ visitors to the newsletter page. Submit clicks, not signups.',
      ),
      contact: rateSchema.describe(
        'Contact page submit clicks ÷ visitors to the contact page. Submit clicks, not messages sent.',
      ),
    })
    .describe('Unique visitors who took each step ÷ unique visitors to the page(s), in %.'),
});

export type ClicksSection = z.infer<typeof clicksSectionSchema>;

export interface ClicksOptions {
  lowVolumeThreshold: number;
  /** The day the site's event schema shipped, YYYY-MM-DD. */
  eventsTrackedSince?: string | undefined;
}

export async function collectClicks(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  options: ClicksOptions,
): Promise<ClicksSection> {
  const listOf = (propertyName: string, nameOf: (label: string) => string) =>
    collectClicksList(umami, websiteId, windows, propertyName, options, nameOf);
  const rateOf = (definition: RateDefinition) =>
    collectRate(umami, websiteId, windows, definition, {
      lowVolumeThreshold: options.lowVolumeThreshold,
      trackedSince: options.eventsTrackedSince,
    });
  const [destinations, bySection, grant, newsletter, contact] = await Promise.all([
    listOf('destination-path', externalName),
    listOf('current-path', sectionName),
    rateOf(RATE_DEFINITIONS.grant),
    rateOf(RATE_DEFINITIONS.newsletter),
    rateOf(RATE_DEFINITIONS.contact),
  ]);
  return { destinations, bySection, rates: { grant, newsletter, contact } };
}

// External clicks counted by one property. The share total is the sum of the
// period's rows: all clicks out, as the values are a few dozen buckets or
// path segments, well under Umami's row limit.
async function collectClicksList(
  umami: UmamiReader,
  websiteId: string,
  windows: ListWindows,
  propertyName: string,
  options: ClicksOptions,
  nameOf: (label: string) => string,
): Promise<ClicksList> {
  const query: EventValuesQuery = { propertyName, filters: EXTERNAL_CLICKS };
  const fetchRows = async (window: DateWindow) =>
    clicksOf(await umami.eventValues(websiteId, windowTimeRange(window), query));
  const rows = await collectAcrossBlocks(windows, fetchRows, options.eventsTrackedSince);
  return withRemainder(
    buildRankedList(rows.period.rows, rows.blocks, {
      limit: CLICKS_LIMIT,
      lowVolumeThreshold: options.lowVolumeThreshold,
      nameOf,
    }),
  );
}

/** The list with `other`: the clicks outside its top items, never negative. */
export function withRemainder(list: RankedList): ClicksList {
  const itemsSum = list.items.reduce((sum, item) => sum + item.value, 0);
  const value = Math.max(0, list.total - itemsSum);
  const sharePercent = list.total === 0 ? null : roundToTenth((value / list.total) * PERCENT);
  return { ...list, other: { value, sharePercent } };
}

function clicksOf(rows: readonly EventValueRow[]): BlockRows {
  return { rows: rows.map((row) => ({ label: row.label, value: row.count })), capped: false };
}

function externalName(bucket: string): string {
  return EXTERNAL_NAMES[bucket] ?? bucket;
}

function sectionName(path: string): string {
  return SECTION_NAMES[path] ?? path;
}
