// A ranked list as a table: each item with its value, share of the total and
// change against a typical two weeks over the last three months. Every
// figure is formatted from its path in the data.

import type { RankedItem, RankedList } from '../../report/rankedList.js';
import { formatFigure } from '../format.js';
import { withArrow } from './arrow.js';
import { html, type SafeHtml } from './html.js';

export interface RankedTableOptions {
  /** States the measure and the comparison. */
  caption: string;
  itemHeading: string;
  valueHeading: string;
  /** The list's path in the report data, such as audience.countries. */
  pathPrefix: string;
}

/** How every list compares, for its caption. */
export const LIST_COMPARISON = 'against a typical two weeks over the last three months';

const NO_DATA = 'No data';

export function rankedTable(list: RankedList, options: RankedTableOptions): SafeHtml {
  if (list.items.length === 0) {
    return html`<p class="list-empty">${options.caption}: No data for this period.</p>`;
  }
  return html`<table class="comparison ranked-list">
<caption>${options.caption}</caption>
<thead><tr><th scope="col">${options.itemHeading}</th><th scope="col">${options.valueHeading}</th><th scope="col">Share</th><th scope="col">vs typical</th></tr></thead>
<tbody>${list.items.map((item, index) => itemRow(item, `${options.pathPrefix}.items.${String(index)}`))}</tbody>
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

function itemRow(item: RankedItem, path: string): SafeHtml {
  const share =
    item.sharePercent === null ? NO_DATA : formatFigure(`${path}.sharePercent`, item.sharePercent);
  return html`<tr><th scope="row">${item.name}</th><td>${formatFigure(`${path}.value`, item.value)}</td><td>${share}</td><td>${listChangeCell(item, path)}</td></tr>`;
}
