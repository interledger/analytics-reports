import { describe, expect, it } from 'vitest';
import { listChangeCell, rankedTable } from '../src/render/template/rankedTable.js';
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
  return rankedTable(list(items), OPTIONS).toString();
}

function cellOf(overrides: Partial<RankedItem>): string {
  return listChangeCell(item(overrides), 'audience.countries.items.0').toString();
}

describe('rankedTable', () => {
  it('adds a column per extra figure, after the change, formatted from its path', () => {
    const page = { ...item({ label: '/grant/', name: '/grant/' }), entries: 1_200 };
    const table = rankedTable(
      { total: 1_000, items: [page] },
      {
        ...OPTIONS,
        pathPrefix: 'topPages',
        extraColumns: [{ heading: 'Entries', key: 'entries' }],
      },
    ).toString();

    expect(table).toContain('<th scope="col">vs typical</th><th scope="col">Entries</th></tr>');
    expect(table).toContain('<td>0.0%</td><td>1,200</td></tr>');
  });

  it('captions the table with its measure and comparison', () => {
    expect(tableOf([item({})])).toContain(`<caption>${OPTIONS.caption}</caption>`);
  });

  it('scopes its header cells to columns, and each item cell to its row', () => {
    const table = tableOf([item({})]);

    expect(table).toContain(
      '<thead><tr><th scope="col">Country</th><th scope="col">Visits</th>' +
        '<th scope="col">Share</th><th scope="col">vs typical</th></tr></thead>',
    );
    expect(table).toContain('<th scope="row">Germany</th>');
  });

  it('shows each item with its value, share and change, formatted', () => {
    const table = tableOf([
      item({ value: 1_234, sharePercent: 33.3, change: { ...STEADY, percentChange: 150 } }),
    ]);

    expect(table).toContain(
      '<td>1,234</td><td>33.3%</td><td><span aria-hidden="true">▲</span> +150.0%</td>',
    );
  });

  it('shows No data for a share when the total is 0', () => {
    expect(tableOf([item({ value: 0, sharePercent: null })])).toContain('<td>No data</td>');
  });

  it('says there is no data for an empty list, with no table', () => {
    const table = rankedTable({ total: 0, items: [] }, OPTIONS).toString();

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
