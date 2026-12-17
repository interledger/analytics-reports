import { describe, expect, it } from 'vitest';
import {
  buildRankedList,
  rankedListSchema,
  UNKNOWN_LABEL,
  type BlockRows,
  type LabeledValue,
  type RankedListOptions,
} from '../src/report/rankedList.js';

const OPTIONS: RankedListOptions = { limit: 5, lowVolumeThreshold: 100 };
const NO_BASELINE = { percentChange: null, lowVolume: false, noRecentHistory: false };

function rows(values: Record<string, number>): LabeledValue[] {
  return Object.entries(values).map(([label, value]) => ({ label, value }));
}

function block(values: Record<string, number>, capped = false): BlockRows {
  return { rows: rows(values), capped };
}

// Six blocks with the same rows.
function sameBlocks(values: Record<string, number>): BlockRows[] {
  return Array.from({ length: 6 }, () => block(values));
}

// Every number anywhere in a value.
function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value).flatMap(numbersIn);
}

function itemOf(list: ReturnType<typeof buildRankedList>, label: string) {
  const item = list.items.find((candidate) => candidate.label === label);
  if (item === undefined) throw new Error(`No item ${label}`);
  return item;
}

describe('buildRankedList', () => {
  it('ranks by value and keeps the top N', () => {
    const period = rows({ a: 10, b: 70, c: 30, d: 50, e: 20, f: 60, g: 40 });

    const list = buildRankedList(period, sameBlocks({}), OPTIONS);

    expect(list.items.map((item) => item.label)).toEqual(['b', 'f', 'd', 'g', 'c']);
  });

  it('breaks ties by label', () => {
    const list = buildRankedList(rows({ b: 5, a: 5 }), sameBlocks({}), OPTIONS);

    expect(list.items.map((item) => item.label)).toEqual(['a', 'b']);
  });

  it('gives each item its share of the total, 1 decimal', () => {
    const list = buildRankedList(rows({ a: 300, b: 200, c: 100 }), sameBlocks({}), OPTIONS);

    expect(list.total).toBe(600);
    expect(list.items.map((item) => item.sharePercent)).toEqual([50, 33.3, 16.7]);
  });

  it('uses the given total for shares', () => {
    const list = buildRankedList(rows({ a: 250 }), sameBlocks({}), { ...OPTIONS, total: 1000 });

    expect(list.total).toBe(1000);
    expect(itemOf(list, 'a').sharePercent).toBe(25);
  });

  it('compares each item with its mean per block, an absent item counting as 0', () => {
    const counts: Record<string, number>[] = [
      { a: 120 },
      {},
      { a: 120 },
      {},
      { a: 120 },
      { a: 120 },
    ];
    const blocks = counts.map((values) => block(values));
    const options = { ...OPTIONS, lowVolumeThreshold: 50 };

    const item = itemOf(buildRankedList(rows({ a: 200 }), blocks, options), 'a');

    expect(item.typical).toBe(80);
    expect(item.change).toEqual({ percentChange: 150, lowVolume: false, noRecentHistory: false });
  });

  it('marks an item with nothing in the 6 blocks as noRecentHistory, with no % change', () => {
    const item = itemOf(buildRankedList(rows({ a: 500 }), sameBlocks({}), OPTIONS), 'a');

    expect(item.typical).toBe(0);
    expect(item.change.noRecentHistory).toBe(true);
    expect(item.change.percentChange).toBeNull();
  });

  it('does not mark noRecentHistory when its typical rounds to 0', () => {
    const blocks = [block({ a: 2 }), ...Array.from({ length: 5 }, () => block({}))];

    const item = itemOf(buildRankedList(rows({ a: 500 }), blocks, OPTIONS), 'a');

    expect(item.typical).toBe(0);
    expect(item.change.noRecentHistory).toBe(false);
  });

  it('gives no baseline to an item missing from a capped block', () => {
    const blocks = [block({ a: 300 }, true), ...sameBlocks({ a: 300, b: 300 }).slice(1)];

    const list = buildRankedList(rows({ a: 300, b: 300 }), blocks, OPTIONS);

    expect(itemOf(list, 'b').typical).toBeNull();
    expect(itemOf(list, 'b').change).toEqual(NO_BASELINE);
    expect(itemOf(list, 'a').typical).toBe(300);
  });

  it('flags low volume when the item or its typical is under the threshold', () => {
    const list = buildRankedList(
      rows({ small: 50, big: 500, fromSmall: 500 }),
      sameBlocks({ small: 500, big: 500, fromSmall: 50 }),
      OPTIONS,
    );

    expect(itemOf(list, 'small').change).toMatchObject({ percentChange: null, lowVolume: true });
    expect(itemOf(list, 'fromSmall').change).toMatchObject({
      percentChange: null,
      lowVolume: true,
    });
    expect(itemOf(list, 'big').change).toMatchObject({ percentChange: 0, lowVolume: false });
  });

  it.each([
    ['all 6 blocks', Array.from({ length: 6 }, () => null)],
    ['the oldest block', [null, ...sameBlocks({ a: 300 }).slice(1)]],
  ])('gives no baseline when %s is null', (_case, blocks) => {
    const list = buildRankedList(rows({ a: 300, b: 300 }), blocks, OPTIONS);

    for (const item of list.items) {
      expect(item.typical).toBeNull();
      expect(item.change).toEqual(NO_BASELINE);
    }
  });

  it('merges labels by mergeKey, summing values', () => {
    const list = buildRankedList(rows({ LinkedIn: 30, linkedin: 20 }), sameBlocks({}), {
      ...OPTIONS,
      mergeKey: (label) => label.toLowerCase(),
    });

    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ label: 'linkedin', value: 50 });
  });

  it('drops excluded labels before ranking and totals', () => {
    const list = buildRankedList(rows({ 'example.org': 900, other: 100 }), sameBlocks({}), {
      ...OPTIONS,
      exclude: (label) => label === 'example.org',
    });

    expect(list.items.map((item) => item.label)).toEqual(['other']);
    expect(list.total).toBe(100);
  });

  it('names each item with nameOf, label kept', () => {
    const list = buildRankedList(rows({ DE: 300 }), sameBlocks({}), {
      ...OPTIONS,
      nameOf: (label) => (label === 'DE' ? 'Germany' : label),
    });

    expect(list.items[0]).toMatchObject({ label: 'DE', name: 'Germany' });
  });

  it('never renames the Unknown item with nameOf', () => {
    const list = buildRankedList([{ label: null, value: 300 }], sameBlocks({}), {
      ...OPTIONS,
      nameOf: (label) => label.toLowerCase(),
    });

    expect(list.items[0]).toMatchObject({ label: UNKNOWN_LABEL, name: UNKNOWN_LABEL });
  });

  it('names an item by its label without nameOf', () => {
    const list = buildRankedList(rows({ DE: 300 }), sameBlocks({}), OPTIONS);

    expect(list.items[0]).toMatchObject({ label: 'DE', name: 'DE' });
  });

  it('normalizes, merges and excludes block rows the same way as the period', () => {
    const options = {
      ...OPTIONS,
      mergeKey: (label: string) => label.toLowerCase(),
      exclude: (label: string) => label === 'self',
    };
    const period = [...rows({ linkedin: 500, self: 500 }), { label: null, value: 500 }];
    const blocks = Array.from({ length: 6 }, () => ({
      rows: [...rows({ LinkedIn: 300, linkedin: 200, self: 900 }), { label: '', value: 500 }],
      capped: false,
    }));

    const list = buildRankedList(period, blocks, options);

    expect(itemOf(list, 'linkedin').typical).toBe(500);
    expect(itemOf(list, UNKNOWN_LABEL).typical).toBe(500);
    expect(list.items.map((item) => item.label)).not.toContain('self');
  });

  it('returns no items and total 0 for an empty period', () => {
    const list = buildRankedList([], sameBlocks({ a: 300 }), OPTIONS);

    expect(list).toEqual({ total: 0, items: [] });
  });

  it('gives no share when the total is 0, and no NaN or Infinity anywhere', () => {
    const list = buildRankedList(rows({ a: 0 }), sameBlocks({}), { ...OPTIONS, total: 0 });

    expect(itemOf(list, 'a').sharePercent).toBeNull();
    expect(numbersIn(list).every(Number.isFinite)).toBe(true);
    expect(() => rankedListSchema.parse(list)).not.toThrow();
  });

  it.each([null, ''])('labels a %j label Unknown', (label) => {
    const list = buildRankedList([{ label, value: 300 }], sameBlocks({}), OPTIONS);

    expect(list.items[0]).toMatchObject({ label: UNKNOWN_LABEL, name: UNKNOWN_LABEL });
  });
});
