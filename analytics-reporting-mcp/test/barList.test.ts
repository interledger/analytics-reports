import { describe, expect, it } from 'vitest';
import { formatFigure } from '../src/render/format.js';
import {
  barGeometry,
  barList,
  listChangeCell,
  typicalKey,
} from '../src/render/template/barList.js';
import { html } from '../src/render/template/html.js';
import type { RankedItem, RankedList } from '../src/report/rankedList.js';

const OPTIONS = {
  caption: 'Top countries by visits, against a typical two weeks over the last three months',
  itemHeading: 'Country',
  valueHeading: 'Visits',
  pathPrefix: 'audience.countries',
};

const STEADY = { percentChange: 0, lowVolume: false, noRecentHistory: false };

function item(overrides: Partial<RankedItem>): RankedItem {
  return {
    label: 'DE',
    name: 'Germany',
    value: 500,
    sharePercent: 50,
    typical: 500,
    change: STEADY,
    ...overrides,
  };
}

function list(items: RankedItem[]): RankedList {
  return { total: 1_000, items };
}

function tableOf(items: RankedItem[]): string {
  return barList(list(items), OPTIONS).toString();
}

// The markup of the body row whose header is the name, up to its closing tag.
function rowOf(table: string, name: string): string {
  const start = table.indexOf(`<tr><th scope="row">${name}</th>`);
  return start === -1 ? '' : table.slice(start, table.indexOf('</tr>', start) + '</tr>'.length);
}

function cellOf(overrides: Partial<RankedItem>): string {
  return listChangeCell(item(overrides), 'audience.countries.items.0').toString();
}

describe('barGeometry', () => {
  it('sizes bars against the largest value or typical in the list', () => {
    const geometry = barGeometry([
      item({ value: 500, typical: 1_000 }),
      item({ value: 250, typical: 200 }),
    ]);

    expect(geometry).toEqual([
      { barPercent: 50, typicalPercent: 100 },
      { barPercent: 25, typicalPercent: 20 },
    ]);
  });

  it('gives every bar width 0 when the list is all zeros', () => {
    const geometry = barGeometry([item({ value: 0, typical: 0 }), item({ value: 0, typical: 0 })]);

    expect(geometry).toEqual([
      { barPercent: 0, typicalPercent: 0 },
      { barPercent: 0, typicalPercent: 0 },
    ]);
  });

  it('never places the typical tick past the end', () => {
    const geometry = barGeometry([
      item({ value: 10, typical: 40 }),
      item({ value: 5, typical: 80 }),
      item({ value: 2, typical: null }),
    ]);

    expect(geometry).toEqual([
      { barPercent: 12.5, typicalPercent: 50 },
      { barPercent: 6.3, typicalPercent: 100 },
      { barPercent: 2.5, typicalPercent: null },
    ]);
    for (const { barPercent, typicalPercent } of geometry) {
      expect(barPercent).toBeGreaterThanOrEqual(0);
      expect(barPercent).toBeLessThanOrEqual(100);
      expect(typicalPercent ?? 0).toBeLessThanOrEqual(100);
    }
  });
});

describe('barList', () => {
  it('draws each bar and typical tick at its own width, in a hidden bar cell', () => {
    const table = tableOf([
      item({ name: 'Germany', value: 500, typical: 1_000 }),
      item({ name: 'Spain', value: 250, typical: 200 }),
    ]);

    expect(rowOf(table, 'Germany')).toContain(
      '<td class="bar-cell" aria-hidden="true"><span class="bar" style="width: 50%"></span>' +
        '<span class="typical-mark" style="left: 100%"></span></td>',
    );
    expect(rowOf(table, 'Spain')).toContain(
      '<td class="bar-cell" aria-hidden="true"><span class="bar" style="width: 25%"></span>' +
        '<span class="typical-mark" style="left: 20%"></span></td>',
    );
  });

  it('leaves out the tick when an item has no typical', () => {
    const table = tableOf([
      item({ name: 'Germany', typical: 400 }),
      item({ name: 'Spain', typical: null, change: { ...STEADY, percentChange: null } }),
    ]);

    expect(rowOf(table, 'Germany')).toContain('typical-mark');
    expect(rowOf(table, 'Spain')).toContain('<span class="bar"');
    expect(rowOf(table, 'Spain')).not.toContain('typical-mark');
  });

  it('hides the bar cell from screen readers, and keeps scoped headers', () => {
    const table = tableOf([item({})]);

    expect(table).toContain('<table class="bar-list">');
    expect(table).toContain(`<caption>${OPTIONS.caption}</caption>`);
    expect(table).toContain(
      '<thead><tr><th scope="col">Country</th><th scope="col" aria-hidden="true"></th>' +
        '<th scope="col">Visits</th><th scope="col">Share</th><th scope="col">vs typical</th>' +
        '</tr></thead>',
    );
    expect(table).toContain('<th scope="row">Germany</th><td class="bar-cell" aria-hidden="true">');
  });

  it('shows each item with its value, share and change, formatted', () => {
    const table = tableOf([
      item({ value: 1_234, sharePercent: 33.3, change: { ...STEADY, percentChange: 150 } }),
    ]);

    expect(table).toContain(
      '</td><td>1,234</td><td>33.3%</td><td><span aria-hidden="true">▲</span> +150.0%</td></tr>',
    );
  });

  it('shows No data for a share when the total is 0', () => {
    expect(tableOf([item({ value: 0, sharePercent: null })])).toContain('<td>No data</td>');
  });

  it('adds the extra cell after the change, and stacks the table when asked', () => {
    const page = { ...item({ label: '/grant/', name: '/grant/' }), entries: 1_200 };
    const table = barList(
      { total: 1_000, items: [page] },
      {
        ...OPTIONS,
        pathPrefix: 'topPages',
        stacked: true,
        extra: {
          heading: 'Started here',
          cell: (row, path) => html`${formatFigure(`${path}.entries`, row.entries)} started here`,
        },
      },
    ).toString();

    expect(table).toContain('<table class="bar-list stacked">');
    expect(table).toContain(
      '<th scope="col">vs typical</th><th scope="col">Started here</th></tr>',
    );
    expect(table).toContain('<td>0.0%</td><td>1,200 started here</td></tr>');
  });

  it('says there is no data for an empty list, with no table', () => {
    const table = barList({ total: 0, items: [] }, OPTIONS).toString();

    expect(table).toContain('No data for this period');
    expect(table).toContain(OPTIONS.caption);
    expect(table).not.toContain('<table');
  });

  it('escapes labels', () => {
    const table = tableOf([item({ label: '<script>&', name: '<script>&' })]);

    expect(table).toContain('<th scope="row">&lt;script&gt;&amp;</th>');
    expect(table).not.toContain('<script>');
  });
});

describe('typicalKey', () => {
  it('explains the tick, with the mark hidden from screen readers', () => {
    expect(typicalKey().toString()).toBe(
      '<p class="bar-key"><span class="typical-mark" aria-hidden="true"></span>' +
        'Typical two weeks over the last three months</p>',
    );
  });
});

describe('listChangeCell', () => {
  it('shows a rise with an up arrow, hidden from screen readers, and a plus sign', () => {
    expect(cellOf({ change: { ...STEADY, percentChange: 150 } })).toBe(
      '<span aria-hidden="true">▲</span> +150.0%',
    );
  });

  it('shows a drop with a down arrow and a minus sign', () => {
    expect(cellOf({ change: { ...STEADY, percentChange: -20 } })).toBe(
      '<span aria-hidden="true">▼</span> −20.0%',
    );
  });

  it('shows no change with no arrow', () => {
    expect(cellOf({})).toBe('0.0%');
  });

  it('says No baseline when the item has no typical', () => {
    expect(
      cellOf({
        typical: null,
        change: { percentChange: null, lowVolume: false, noRecentHistory: false },
      }),
    ).toBe('No baseline');
  });

  it('says None in prior 3 months, not low volume, for an item with no recent history', () => {
    const cell = cellOf({
      typical: 0,
      change: { percentChange: null, lowVolume: true, noRecentHistory: true },
    });

    expect(cell).toBe('None in prior 3 months');
  });

  it('says Low volume for a low-volume change', () => {
    expect(
      cellOf({ change: { percentChange: null, lowVolume: true, noRecentHistory: false } }),
    ).toBe('Low volume');
  });

  it('never calls an item new', () => {
    const cells = [
      cellOf({
        typical: 0,
        change: { percentChange: null, lowVolume: true, noRecentHistory: true },
      }),
      cellOf({
        typical: null,
        change: { percentChange: null, lowVolume: false, noRecentHistory: false },
      }),
    ];

    expect(cells.join(' ')).not.toMatch(/\bnew\b/i);
  });
});
