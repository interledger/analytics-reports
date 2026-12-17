// A top-N list (countries, pages, referrers), each item with its share of
// the total and its change against a typical two weeks over the last three
// months: its mean per block over the THREE_MONTH_BLOCKS blocks before the
// period. An item absent from a block counts as 0 there.
//
// An item with nothing in any block is marked noRecentHistory, never "new":
// Umami has no publish dates, so an old page nobody read looks the same.
// A null block (before tracking) gives every item no baseline, and so does a
// capped block (Umami's row limit) to an item missing from it: the item may
// be past the cap, so it doesn't count as 0.

import { z } from 'zod';
import { countChange, PERCENT, percentChangeSchema, roundToTenth } from './change.js';

export interface LabeledValue {
  /** Null or empty when Umami has no value, such as direct traffic. */
  label: string | null;
  value: number;
}

export interface BlockRows {
  rows: readonly LabeledValue[];
  /** Umami cut the list at its row limit: more rows may exist. */
  capped: boolean;
}

export const UNKNOWN_LABEL = 'Unknown';

export interface RankedListOptions {
  limit: number;
  lowVolumeThreshold: number;
  /** The share denominator. Default: the sum of the period's values after merge and exclude. */
  total?: number;
  /** Labels with the same key are one item, labeled by the key: for example lowercase, for UTM. Not applied to UNKNOWN_LABEL. */
  mergeKey?: (label: string) => string;
  /** Labels to drop, before ranking and totals. */
  exclude?: (label: string) => boolean;
  /** The name readers see. Default: the label. Not applied to UNKNOWN_LABEL. */
  nameOf?: (label: string) => string;
}

const listChangeSchema = percentChangeSchema.extend({
  noRecentHistory: z
    .boolean()
    .describe(
      'Nothing in any block of the last three months, but some in the period. Show "none in prior 3 months", ' +
        'never "new": an older item that came back looks the same.',
    ),
});

export const rankedItemSchema = z.object({
  label: z.string().describe(`The value as Umami records it. "${UNKNOWN_LABEL}" when it has none.`),
  name: z.string().describe('The name readers see: cite this one in text.'),
  value: z.number().describe("The period's count, in the list's measure."),
  sharePercent: z
    .number()
    .nullable()
    .describe("value ÷ the list's total × 100, 1 decimal. Null when the total is 0."),
  typical: z
    .number()
    .nullable()
    .describe(
      'The mean per 2-week block over the last three months, rounded. Null: no baseline, ' +
        'because a block predates tracking or Umami cut a block before this item.',
    ),
  change: listChangeSchema.describe('The period against typical. Shown, never flagged as unusual.'),
});

export const rankedListSchema = z.object({
  total: z.number().describe("The period's total in the list's measure, the share denominator."),
  items: z.array(rankedItemSchema).describe('The top items, largest first.'),
});

export type RankedItem = z.infer<typeof rankedItemSchema>;
export type RankedList = z.infer<typeof rankedListSchema>;
type ListChange = z.infer<typeof listChangeSchema>;

// Sums per label, after naming, dropping and merging the labels.
type Totals = ReadonlyMap<string, number>;

interface Baseline {
  blocks: readonly { totals: Totals; capped: boolean }[];
}

const NO_BASELINE: ListChange = { percentChange: null, lowVolume: false, noRecentHistory: false };

export function buildRankedList(
  period: readonly LabeledValue[],
  blocks: readonly (BlockRows | null)[],
  options: RankedListOptions,
): RankedList {
  const periodTotals = mergeRows(period, options);
  const total = options.total ?? sum(periodTotals.values());
  const baseline = baselineOf(blocks, options);
  const items = [...periodTotals]
    .toSorted(([labelA, a], [labelB, b]) => b - a || compareLabels(labelA, labelB))
    .slice(0, options.limit)
    .map(([label, value]) => itemOf(label, value, total, baseline, options));
  return { total, items };
}

/** A label as items carry it: UNKNOWN_LABEL when Umami has none. */
export function normalizeLabel(label: string | null): string {
  return label === null || label === '' ? UNKNOWN_LABEL : label;
}

function mergeRows(rows: readonly LabeledValue[], options: RankedListOptions): Totals {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const label = normalizeLabel(row.label);
    if (options.exclude?.(label) === true) continue;
    const key = label === UNKNOWN_LABEL ? label : (options.mergeKey?.(label) ?? label);
    totals.set(key, (totals.get(key) ?? 0) + row.value);
  }
  return totals;
}

// Undefined when any block is null, or there are none: no item has a baseline.
function baselineOf(
  blocks: readonly (BlockRows | null)[],
  options: RankedListOptions,
): Baseline | undefined {
  if (blocks.length === 0 || blocks.some((block) => block === null)) return undefined;
  return {
    blocks: blocks.flatMap((block) =>
      block === null ? [] : [{ totals: mergeRows(block.rows, options), capped: block.capped }],
    ),
  };
}

// The unrounded sum over the blocks, or undefined when the item has no
// baseline: a block is missing, or a capped block doesn't list it.
function sumOverBlocks(label: string, baseline: Baseline | undefined): number | undefined {
  if (baseline === undefined) return undefined;
  let blocksSum = 0;
  for (const block of baseline.blocks) {
    const value = block.totals.get(label);
    if (value === undefined && block.capped) return undefined;
    blocksSum += value ?? 0;
  }
  return blocksSum;
}

function itemOf(
  label: string,
  value: number,
  total: number,
  baseline: Baseline | undefined,
  options: RankedListOptions,
): RankedItem {
  const blocksSum = sumOverBlocks(label, baseline);
  const typical =
    blocksSum === undefined || baseline === undefined
      ? null
      : Math.round(blocksSum / baseline.blocks.length);
  return {
    label,
    name: label === UNKNOWN_LABEL ? label : (options.nameOf?.(label) ?? label),
    value,
    sharePercent: total === 0 ? null : roundToTenth((value / total) * PERCENT),
    typical,
    change: changeOf(value, typical, blocksSum, options.lowVolumeThreshold),
  };
}

function changeOf(
  value: number,
  typical: number | null,
  blocksSum: number | undefined,
  threshold: number,
): ListChange {
  if (typical === null || blocksSum === undefined) return NO_BASELINE;
  const noRecentHistory = value > 0 && blocksSum === 0;
  const change = countChange(value, typical, threshold);
  return noRecentHistory
    ? { percentChange: null, lowVolume: change.lowVolume, noRecentHistory }
    : { ...change, noRecentHistory };
}

function compareLabels(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sum(values: Iterable<number>): number {
  let result = 0;
  for (const value of values) result += value;
  return result;
}
