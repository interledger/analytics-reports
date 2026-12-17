// A ranked list as a table: each item with its value, share of the total and
// change against a typical two weeks over the last three months. Every
// figure is formatted from its path in the data.

import type { RankedItem, RankedList } from '../../report/rankedList.js';
import { formatFigure } from '../format.js';
import { withArrow } from './arrow.js';
import { html, type SafeHtml } from './html.js';

// The keys of an item that hold a number, such as a top page's entries.
type NumberKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T] & string;

/** A figure an item has besides the list's own, shown after the change. */
export interface ExtraColumn<T> {
  heading: string;
  /** The item's key, also the last key of the figure's path: it picks the format. */
  key: NumberKey<T>;
}

export interface RankedTableOptions<T extends RankedItem = RankedItem> {
  /** States the measure and the comparison. */
  caption: string;
  itemHeading: string;
  valueHeading: string;
  /** The list's path in the report data, such as audience.countries. */
  pathPrefix: string;
  extraColumns?: readonly ExtraColumn<T>[];
}

/** How every list compares, for its caption. */
export const LIST_COMPARISON = 'against a typical two weeks over the last three months';

const NO_DATA = 'No data';

export function rankedTable<T extends RankedItem>(
  list: Pick<RankedList, 'total'> & { items: readonly T[] },
  options: RankedTableOptions<T>,
): SafeHtml {
  if (list.items.length === 0) {
    return html`<p class="list-empty">${options.caption}: No data for this period.</p>`;
  }
  const extraColumns = options.extraColumns ?? [];
  const extraHeadings = extraColumns.map((column) => html`<th scope="col">${column.heading}</th>`);
  return html`<table class="comparison ranked-list">
<caption>${options.caption}</caption>
<thead><tr><th scope="col">${options.itemHeading}</th><th scope="col">${options.valueHeading}</th><th scope="col">Share</th><th scope="col">vs typical</th>${extraHeadings}</tr></thead>
<tbody>${list.items.map((item, index) => itemRow(item, `${options.pathPrefix}.items.${String(index)}`, extraColumns))}</tbody>
</table>`;
}

// The first that applies: no baseline, none in prior 3 months, low volume,
// else the signed change. Never "new": an older item that came back looks
// the same as a new one.
export function listChangeCell(item: RankedItem, path: string): SafeHtml {
  const { change } = item;
  if (item.typical === null) return html`No baseline`;
  if (change.noRecentHistory) return html`None in prior 3 months`;
  if (change.lowVolume) return html`Low volume`;
  if (change.percentChange === null) return html`No baseline`;
  const figure = formatFigure(`${path}.change.percentChange`, change.percentChange);
  return withArrow(change.percentChange, figure);
}

function itemRow<T extends RankedItem>(
  item: T,
  path: string,
  extraColumns: readonly ExtraColumn<T>[],
): SafeHtml {
  const share =
    item.sharePercent === null ? NO_DATA : formatFigure(`${path}.sharePercent`, item.sharePercent);
  const extraCells = extraColumns.map(
    ({ key }) => html`<td>${formatFigure(`${path}.${key}`, item[key] as number)}</td>`,
  );
  return html`<tr><th scope="row">${item.name}</th><td>${formatFigure(`${path}.value`, item.value)}</td><td>${share}</td><td>${listChangeCell(item, path)}</td>${extraCells}</tr>`;
}
