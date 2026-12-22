import { describe, expect, it } from 'vitest';
import { clicksPie, PIE_SLOTS, sliceAngles } from '../src/render/template/pieChart.js';
import { CLICKS_LIMIT, type ClicksList } from '../src/report/clicks.js';
import type { RankedItem } from '../src/report/rankedList.js';

const OPTIONS = {
  title: 'Clicks out by destination',
  caption:
    'Top destinations of clicks out to other sites, against a typical two weeks over the last three months',
  itemHeading: 'Destination',
  pathPrefix: 'clicks.destinations',
  otherName: 'All other destinations',
};

function item(overrides: Partial<RankedItem>): RankedItem {
  return {
    label: 'other_external',
    name: 'Other sites',
    value: 316,
    sharePercent: 52.7,
    typical: 250,
    change: { percentChange: 26.4, lowVolume: false, noRecentHistory: false },
    ...overrides,
  };
}

// Other sites, 316 (52.7%), then the remainder, 284 (47.3%), of 600.
const DESTINATIONS: ClicksList = {
  total: 600,
  items: [item({})],
  other: { value: 284, sharePercent: 47.3 },
};

function pieOf(list: ClicksList, options = OPTIONS): string {
  return clicksPie(list, options).toString();
}

// The markup of the legend row whose header is the name, up to its closing tag.
function legendRowOf(pie: string, name: string): string {
  const header = pie.indexOf(`<th scope="row">${name}</th>`);
  if (header === -1) return '';
  const start = pie.lastIndexOf('<tr>', header);
  return pie.slice(start, pie.indexOf('</tr>', header) + '</tr>'.length);
}

// The text of every SVG label with the class, in markup order.
function textsOf(pie: string, className: string): string[] {
  const pattern = new RegExp(`<text class="${className}[^"]*"[^>]*>([^<]*)</text>`, 'g');
  return [...pie.matchAll(pattern)].map((match) => match[1] ?? '');
}

function outsideLabelsOf(pie: string): { anchor: string; x: number; y: number }[] {
  const pattern = /<text class="outside-label" text-anchor="(\w+)" x="([-\d.]+)" y="([-\d.]+)">/g;
  return [...pie.matchAll(pattern)].map((match) => ({
    anchor: match[1] ?? '',
    x: Number(match[2]),
    y: Number(match[3]),
  }));
}

describe('sliceAngles', () => {
  it('splits the circle in proportion, clockwise from the top', () => {
    const angles = sliceAngles([300, 100], 400);

    expect(angles).toHaveLength(2);
    expect(angles[0]?.start).toBeCloseTo(-Math.PI / 2);
    expect(angles[0]?.end).toBeCloseTo(Math.PI);
    expect(angles[1]?.start).toBeCloseTo(Math.PI);
    expect(angles[1]?.end).toBeCloseTo((3 * Math.PI) / 2);
  });
});

describe('clicksPie', () => {
  it('adds the remainder as the last slice, named and gray', () => {
    const pie = pieOf(DESTINATIONS);

    expect(pie).toMatch(/<path class="slice-1"[^>]*>[^]*<path class="slice-other"/);
    expect(legendRowOf(pie, 'All other destinations')).toContain('<td>284</td>');
    expect(pie).toMatch(/<text class="slice-label ink-text"[^>]*>47\.3%<\/text>/);
  });

  it('leaves out the remainder slice when it is 0', () => {
    const pie = pieOf({
      total: 539,
      items: [
        item({ value: 316, sharePercent: 58.6 }),
        item({ name: 'GitHub', value: 223, sharePercent: 41.4 }),
      ],
      other: { value: 0, sharePercent: 0 },
    });

    expect(pie).not.toContain('slice-other');
    expect(pie).not.toContain('All other destinations');
  });

  it('draws a full circle for one item with every click', () => {
    const pie = pieOf({
      total: 316,
      items: [item({ sharePercent: 100 })],
      other: { value: 0, sharePercent: 0 },
    });

    expect(pie).toMatch(/<circle class="slice-1"/);
    expect(pie).not.toContain('<path');
  });

  it('closes the pie at 12 o’clock when the items outnumber the total', () => {
    const pie = pieOf({
      total: 500,
      items: [item({ value: 316 }), item({ name: 'GitHub', value: 223 })],
      other: { value: 0, sharePercent: 0 },
    });
    const paths = [...pie.matchAll(/<path class="[\w-]+" d="([^"]+)"/g)].map((match) => match[1]);

    expect(paths.at(-1)).toMatch(/ 85 2 Z$/);
  });

  it('labels a full circle at its center', () => {
    const pie = pieOf({
      total: 316,
      items: [item({ sharePercent: 100 })],
      other: { value: 0, sharePercent: 0 },
    });

    expect(pie).toContain('<text class="slice-label ink-white" x="85" y="85">100.0%</text>');
  });

  it('says there is no data, with no chart, when there were no clicks', () => {
    const empty = pieOf({ total: 0, items: [], other: { value: 0, sharePercent: null } });

    expect(empty).toBe(`<p class="list-empty">${OPTIONS.caption}: No data for this period.</p>`);
    expect(empty).not.toContain('<svg');
    expect(empty).not.toContain('NaN');
  });

  it('is an image with a title and a description naming every slice with its clicks and share', () => {
    const pie = pieOf(DESTINATIONS);

    expect(pie).toContain(
      '<svg class="pie" viewBox="0 0 170 170" role="img" ' +
        'aria-labelledby="clicks-destinations-pie-title clicks-destinations-pie-desc">',
    );
    expect(pie).toContain(
      '<title id="clicks-destinations-pie-title">Clicks out by destination</title>',
    );
    expect(pie).toContain(
      '<desc id="clicks-destinations-pie-desc">Clicks out by destination: ' +
        'Other sites, 316 clicks, 52.7%; All other destinations, 284 clicks, 47.3%.</desc>',
    );
  });

  it('labels slices of at least 8% inside, and smaller ones outside with a line', () => {
    const pie = pieOf({
      total: 1_000,
      items: [
        item({ value: 900, sharePercent: 90 }),
        item({ name: 'GitHub', value: 80, sharePercent: 8 }),
        item({ name: 'Slack', value: 20, sharePercent: 2 }),
      ],
      other: { value: 0, sharePercent: 0 },
    });

    expect(textsOf(pie, 'slice-label')).toEqual(['90.0%', '8.0%']);
    expect(textsOf(pie, 'outside-label')).toEqual(['2.0%']);
    expect(pie.match(/<line class="leader"/g)).toHaveLength(1);
  });

  it("puts an outside label in a column beside the pie, on its slice's side", () => {
    // A small first slice ends just right of 12 o'clock; a small last one
    // starts just left of it.
    const pie = pieOf({
      total: 1_000,
      items: [
        item({ name: 'Right', value: 50, sharePercent: 5 }),
        item({ name: 'Big', value: 900, sharePercent: 90 }),
      ],
      other: { value: 50, sharePercent: 5 },
    });
    const outside = outsideLabelsOf(pie);

    expect(outside.map(({ anchor, x }) => ({ anchor, x }))).toEqual([
      { anchor: 'start', x: 178 },
      { anchor: 'end', x: -8 },
    ]);
  });

  it('pushes outside labels in a column apart, so they never overlap', () => {
    const pie = pieOf({
      total: 1_000,
      items: [
        item({ value: 700, sharePercent: 70 }),
        item({ name: 'blog', value: 200, sharePercent: 20 }),
        item({ name: 'events', value: 50, sharePercent: 5 }),
        item({ name: 'Home page', value: 30, sharePercent: 3 }),
        item({ name: 'summit', value: 10, sharePercent: 1 }),
      ],
      other: { value: 10, sharePercent: 1 },
    });
    const ys = outsideLabelsOf(pie)
      .map(({ y }) => y)
      .sort((a, b) => a - b);

    expect(ys).toHaveLength(4);
    for (let index = 1; index < ys.length; index++) {
      expect((ys[index] ?? 0) - (ys[index - 1] ?? 0)).toBeGreaterThanOrEqual(12);
    }
  });

  it('inks each label for contrast on its slice', () => {
    const items = [10, 10, 10, 10, 10].map((sharePercent, index) =>
      item({ name: `Item ${String(index)}`, value: 100, sharePercent }),
    );
    const pie = pieOf({ total: 600, items, other: { value: 100, sharePercent: 16.7 } });
    const inks = [...pie.matchAll(/<text class="slice-label ([\w-]+)"/g)].map((match) => match[1]);

    expect(inks).toEqual([
      'ink-white',
      'ink-white',
      'ink-black',
      'ink-white',
      'ink-text',
      'ink-text',
    ]);
  });

  it('shows each legend row with its value and change, the remainder with no typical', () => {
    const pie = pieOf(DESTINATIONS);

    expect(pie).toContain('<table class="pie-legend">\n<caption>' + OPTIONS.caption + '</caption>');
    expect(pie).toContain(
      '<thead><tr><th scope="col" aria-hidden="true"></th><th scope="col">Destination</th>' +
        '<th scope="col">Clicks</th><th scope="col">vs typical</th></tr></thead>',
    );
    expect(legendRowOf(pie, 'Other sites')).toBe(
      '<tr><td aria-hidden="true"><span class="swatch slice-1"></span></td>' +
        '<th scope="row">Other sites</th><td>316</td>' +
        '<td><span aria-hidden="true">▲</span> +26.4%</td></tr>',
    );
    expect(legendRowOf(pie, 'All other destinations')).toBe(
      '<tr><td aria-hidden="true"><span class="swatch slice-other"></span></td>' +
        '<th scope="row">All other destinations</th><td>284</td>' +
        '<td><span aria-hidden="true">—</span><span class="visually-hidden">No typical</span></td></tr>',
    );
  });

  it('never has more colored slices than PIE_SLOTS', () => {
    expect(CLICKS_LIMIT).toBeLessThanOrEqual(PIE_SLOTS);
  });

  it('refuses a list with more items than PIE_SLOTS, rather than reuse a color', () => {
    const items = Array.from({ length: PIE_SLOTS + 1 }, (_, index) =>
      item({ name: `Item ${String(index)}`, value: 10, sharePercent: 10 }),
    );

    expect(() => pieOf({ total: 80, items, other: { value: 0, sharePercent: 0 } })).toThrow(
      /more than 7/,
    );
  });

  it('gives two pies different title ids', () => {
    const bySection = pieOf(DESTINATIONS, {
      ...OPTIONS,
      title: 'Clicks out by page section',
      pathPrefix: 'clicks.bySection',
    });

    expect(bySection).toContain('<title id="clicks-bySection-pie-title">');
    expect(bySection).toContain('<desc id="clicks-bySection-pie-desc">');
  });

  it('escapes names', () => {
    const pie = pieOf({ ...DESTINATIONS, items: [item({ name: '<b>Sites</b>' })] });

    expect(pie).toContain('&lt;b&gt;Sites&lt;/b&gt;');
    expect(pie).not.toContain('<b>');
  });
});
