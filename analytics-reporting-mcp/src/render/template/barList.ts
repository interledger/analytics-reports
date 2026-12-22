// A ranked list as a bar list: each item with a bar for its value, a tick
// for its typical two weeks over the last three months, then its value,
// share of the total and change. The bars are geometry, hidden from screen
// readers; every printed figure is formatted from its path in the data.

import { PERCENT, roundToTenth } from '../../report/change.js';
import type { RankedItem, RankedList } from '../../report/rankedList.js';
import { formatFigure } from '../format.js';
import { withArrow } from './arrow.js';
import { html, type SafeHtml } from './html.js';

/** A figure an item has besides the list's own, shown after the change. */
export interface ExtraColumn<T> {
  heading: string;
  cell: (item: T, path: string) => SafeHtml;
}

export interface BarListOptions<T extends RankedItem> {
  /** States the measure and the comparison. */
  caption: string;
  itemHeading: string;
  valueHeading: string;
  /** The list's path in the report data, such as audience.countries. */
  pathPrefix: string;
  extra?: ExtraColumn<T>;
  /** Puts each row's name on its own line above the bar, for long names. */
  stacked?: boolean;
}

/** Where an item's bar ends and its typical tick sits, in % of the bar cell. */
export interface BarGeometry {
  barPercent: number;
  typicalPercent: number | null;
}

/** How every list compares, for its caption. */
export const LIST_COMPARISON = 'against a typical two weeks over the last three months';

const NO_DATA = 'No data';
// Never used: barGeometry gives one per item. Keeps the row types exact.
const NO_BAR: BarGeometry = { barPercent: 0, typicalPercent: null };

export function barList<T extends RankedItem>(
  list: Pick<RankedList, 'total'> & { items: readonly T[] },
  options: BarListOptions<T>,
): SafeHtml {
  if (list.items.length === 0) {
    return html`<p class="list-empty">${options.caption}: No data for this period.</p>`;
  }
  const geometry = barGeometry(list.items);
  const tableClass = options.stacked === true ? 'bar-list stacked' : 'bar-list';
  return html`<table class="${tableClass}">
<caption>${options.caption}</caption>
${headerRow(options)}
<tbody>${list.items.map((item, index) => itemRow(item, geometry[index] ?? NO_BAR, `${options.pathPrefix}.items.${String(index)}`, options.extra))}</tbody>
</table>`;
}

/** The key to the typical tick, once per section, after its last list. */
export function typicalKey(): SafeHtml {
  return html`<p class="bar-key"><span class="typical-mark" aria-hidden="true"></span>Typical two weeks over the last three months</p>`;
}

// One scale for the whole list, so the bars and ticks compare: the largest
// value or typical. Every width is 0 when the scale is.
export function barGeometry(items: readonly RankedItem[]): BarGeometry[] {
  const scale = Math.max(0, ...items.flatMap((item) => [item.value, item.typical ?? 0]));
  const percentOf = (value: number): number =>
    scale === 0 ? 0 : roundToTenth((value / scale) * PERCENT);
  return items.map((item) => ({
    barPercent: percentOf(item.value),
    typicalPercent: item.typical === null ? null : percentOf(item.typical),
  }));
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

// The bar column has no heading, and is hidden like its cells, so a screen
// reader pairs each figure with its own heading.
function headerRow<T extends RankedItem>(options: BarListOptions<T>): SafeHtml {
  const extraHeading = options.extra && html`<th scope="col">${options.extra.heading}</th>`;
  return html`<thead><tr><th scope="col">${options.itemHeading}</th><th scope="col" aria-hidden="true"></th><th scope="col">${options.valueHeading}</th><th scope="col">Share</th><th scope="col">vs typical</th>${extraHeading}</tr></thead>`;
}

function itemRow<T extends RankedItem>(
  item: T,
  geometry: BarGeometry,
  path: string,
  extra: ExtraColumn<T> | undefined,
): SafeHtml {
  const share =
    item.sharePercent === null ? NO_DATA : formatFigure(`${path}.sharePercent`, item.sharePercent);
  const extraCell = extra && html`<td>${extra.cell(item, path)}</td>`;
  return html`<tr><th scope="row">${item.name}</th>${barCell(geometry)}<td>${formatFigure(`${path}.value`, item.value)}</td><td>${share}</td><td>${listChangeCell(item, path)}</td>${extraCell}</tr>`;
}

function barCell({ barPercent, typicalPercent }: BarGeometry): SafeHtml {
  const tick =
    typicalPercent !== null &&
    html`<span class="typical-mark" style="left: ${typicalPercent}%"></span>`;
  return html`<td class="bar-cell" aria-hidden="true"><span class="bar" style="width: ${barPercent}%"></span>${tick}</td>`;
}
