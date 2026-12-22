// A clicks list as a pie with a legend: a slice per item, largest first and
// clockwise from 12 o'clock, then a gray slice for every other click. The
// pie is an image whose description gives every slice; each slice's share is
// printed on it, or beside the pie with a line for a small one. The legend is
// a real table that names each slice with its clicks and change, so nothing
// rests on color. Slice angles are geometry; every printed figure is
// formatted from its path.

import type { ClicksList } from '../../report/clicks.js';
import type { RankedItem } from '../../report/rankedList.js';
import { formatFigure } from '../format.js';
import { listChangeCell } from './barList.js';
import { html, type SafeHtml } from './html.js';
import { roundCoordinate } from './svg.js';

/** Colored slices a pie has: one per palette slot, never reused. */
export const PIE_SLOTS = 7;

export interface PieOptions {
  /** Names the pie, for screen readers. */
  title: string;
  /** States the measure and the comparison, above the legend. */
  caption: string;
  itemHeading: string;
  /** The list's path in the report data, such as clicks.destinations. */
  pathPrefix: string;
  /** How readers see `other`, such as "All other destinations". */
  otherName: string;
}

export interface SliceAngle {
  /** Radians; 0 is 3 o'clock, and angles grow clockwise on the page. */
  start: number;
  end: number;
}

interface OutsideLabel {
  share: string;
  /** The slice's middle angle, where its line starts. */
  middle: number;
  /** In the column right of the pie, or left. */
  right: boolean;
  y: number;
}

interface Slice {
  name: string;
  value: number;
  /** The value, formatted. */
  clicks: string;
  /** The share, formatted, or null when there is none. */
  share: string | null;
  sharePercent: number | null;
  /** Its slot's class: slice-1 … slice-7, or slice-other. */
  slot: string;
  /** The label's ink, for contrast on the slot's color. */
  ink: string;
  change: SafeHtml;
}

const FULL_TURN = 2 * Math.PI;
const TWELVE_O_CLOCK = -Math.PI / 2;
// One viewBox unit is one CSS pixel when the pie prints 45mm wide.
const VIEW_SIZE = 170;
const CENTER = VIEW_SIZE / 2;
// Leaves room for the half of the white gap that falls outside the edge.
const RADIUS = CENTER - 2;
const LABEL_RADIUS = 0.62 * RADIUS;
/** A slice's share needs this much room, in %, to carry its label inside. */
const MIN_LABELED_SHARE = 8;
// Smaller slices' labels sit in a column this far past the edge, each joined
// to its slice by a line, and at least a line apart from one another. They
// draw outside the viewBox, so the pie keeps its size and place.
const OUTSIDE_COLUMN_GAP = 10;
const OUTSIDE_LINE_HEIGHT = 12;
// Where the line starts past the edge (half the white gap), and stops short
// of its label.
const LEADER_START = 1;
const LEADER_END_GAP = 2;
const NO_DATA = 'No data';
const OTHER_SLOT = 'slice-other';
// Label ink per slot, each at least 4.5:1 on its slot's color.
const SLOT_INKS = [
  'ink-white',
  'ink-white',
  'ink-black',
  'ink-white',
  'ink-text',
  'ink-text',
  'ink-text',
] as const;
const OTHER_INK = 'ink-text';
// `other` has no typical: its change cell says so to screen readers only.
const NO_TYPICAL = html`<span aria-hidden="true">—</span><span class="visually-hidden">No typical</span>`;

export function clicksPie(list: ClicksList, options: PieOptions): SafeHtml {
  if (list.items.length > PIE_SLOTS) {
    throw new Error(
      `${options.pathPrefix} has ${String(list.items.length)} items: a pie has no color for more than ${String(PIE_SLOTS)}.`,
    );
  }
  const slices = slicesOf(list, options);
  // The slices' own sum, not the total: the pie always closes, even if
  // Umami's counts disagree and the items outnumber the total.
  const sum = slices.reduce((total, slice) => total + slice.value, 0);
  if (list.total === 0 || sum === 0) {
    return html`<p class="list-empty">${options.caption}: No data for this period.</p>`;
  }
  return html`<div class="pie-block">${pieSvg(slices, sum, options)}${legend(slices, options)}</div>`;
}

// Each slice's start and end, in proportion to the total, from 12 o'clock.
export function sliceAngles(values: readonly number[], total: number): SliceAngle[] {
  let start = TWELVE_O_CLOCK;
  return values.map((value) => {
    const end = start + (value / total) * FULL_TURN;
    const angle = { start, end };
    start = end;
    return angle;
  });
}

function slicesOf(list: ClicksList, options: PieOptions): Slice[] {
  const items = list.items.map((item, index) =>
    itemSlice(item, index, `${options.pathPrefix}.items.${String(index)}`),
  );
  if (list.other.value === 0) return items;
  return [...items, otherSlice(list.other, options)];
}

function itemSlice(item: RankedItem, index: number, path: string): Slice {
  return {
    name: item.name,
    value: item.value,
    clicks: formatFigure(`${path}.value`, item.value),
    share: shareOf(item.sharePercent, path),
    sharePercent: item.sharePercent,
    slot: `slice-${String(index + 1)}`,
    ink: SLOT_INKS[index] ?? OTHER_INK,
    change: listChangeCell(item, path),
  };
}

function otherSlice(other: ClicksList['other'], options: PieOptions): Slice {
  const path = `${options.pathPrefix}.other`;
  return {
    name: options.otherName,
    value: other.value,
    clicks: formatFigure(`${path}.value`, other.value),
    share: shareOf(other.sharePercent, path),
    sharePercent: other.sharePercent,
    slot: OTHER_SLOT,
    ink: OTHER_INK,
    change: NO_TYPICAL,
  };
}

function shareOf(sharePercent: number | null, path: string): string | null {
  return sharePercent === null ? null : formatFigure(`${path}.sharePercent`, sharePercent);
}

// Ids from the list's path, so two pies on a page never share one.
function pieSvg(slices: readonly Slice[], sum: number, options: PieOptions): SafeHtml {
  const id = `${options.pathPrefix.replaceAll('.', '-')}-pie`;
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const angles = sliceAngles(
    slices.map((slice) => slice.value),
    sum,
  );
  const shapes = slices.map((slice, index) => sliceShape(slice, angles[index]));
  const labels = slices.map((slice, index) => sliceLabel(slice, angles[index]));
  const outside = outsideLabels(slices, angles).map(drawOutsideLabel);
  return html`<svg class="pie" viewBox="0 0 ${VIEW_SIZE} ${VIEW_SIZE}" role="img" aria-labelledby="${titleId} ${descId}"><title id="${titleId}">${options.title}</title><desc id="${descId}">${describe(slices, options.title)}</desc>${shapes}${labels}${outside}</svg>`;
}

function describe(slices: readonly Slice[], title: string): string {
  const parts = slices.map(
    (slice) => `${slice.name}, ${slice.clicks} clicks, ${slice.share ?? NO_DATA}`,
  );
  return `${title}: ${parts.join('; ')}.`;
}

// A slice that fills the circle is a circle: an arc can't start and end at
// the same point. One that fills nothing is left out.
function sliceShape(slice: Slice, angle: SliceAngle | undefined): SafeHtml | null {
  if (angle === undefined || angle.end === angle.start) return null;
  const span = angle.end - angle.start;
  if (span >= FULL_TURN) {
    return html`<circle class="${slice.slot}" cx="${CENTER}" cy="${CENTER}" r="${RADIUS}"></circle>`;
  }
  const from = pointAt(angle.start, RADIUS);
  const to = pointAt(angle.end, RADIUS);
  const largeArc = span > Math.PI ? 1 : 0;
  const d = `M ${String(CENTER)} ${String(CENTER)} L ${from} A ${String(RADIUS)} ${String(RADIUS)} 0 ${String(largeArc)} 1 ${to} Z`;
  return html`<path class="${slice.slot}" d="${d}"></path>`;
}

function fitsInside(slice: Slice): boolean {
  return slice.sharePercent !== null && slice.sharePercent >= MIN_LABELED_SHARE;
}

function sliceLabel(slice: Slice, angle: SliceAngle | undefined): SafeHtml | null {
  if (angle === undefined || slice.share === null || !fitsInside(slice)) return null;
  // A full circle has no middle angle: its label sits at the center.
  const radius = angle.end - angle.start >= FULL_TURN ? 0 : LABEL_RADIUS;
  const [x, y] = coordinatesAt((angle.start + angle.end) / 2, radius);
  return html`<text class="slice-label ${slice.ink}" x="${x}" y="${y}">${slice.share}</text>`;
}

// The labels of slices too small for one inside, in a column on the side of
// the pie their slice is on, at its height unless that would overlap.
function outsideLabels(slices: readonly Slice[], angles: readonly SliceAngle[]): OutsideLabel[] {
  const labels = slices.flatMap((slice, index) => {
    const angle = angles[index];
    if (angle === undefined || slice.share === null || fitsInside(slice)) return [];
    const middle = (angle.start + angle.end) / 2;
    const [, y] = coordinatesAt(middle, RADIUS);
    return [{ share: slice.share, middle, right: Math.cos(middle) >= 0, y }];
  });
  spreadApart(labels.filter((label) => label.right));
  spreadApart(labels.filter((label) => !label.right));
  return labels;
}

// Moves each label in a column down until it is a line below the one above.
function spreadApart(column: readonly OutsideLabel[]): void {
  const topDown = [...column].sort((a, b) => a.y - b.y);
  topDown.forEach((label, index) => {
    const above = topDown[index - 1];
    if (above !== undefined) label.y = Math.max(label.y, above.y + OUTSIDE_LINE_HEIGHT);
  });
}

function drawOutsideLabel({ share, middle, right, y }: OutsideLabel): SafeHtml {
  const [edgeX, edgeY] = coordinatesAt(middle, RADIUS + LEADER_START);
  const reach = RADIUS + OUTSIDE_COLUMN_GAP;
  const x = right ? CENTER + reach : CENTER - reach;
  const lineEnd = right ? x - LEADER_END_GAP : x + LEADER_END_GAP;
  const anchor = right ? 'start' : 'end';
  const labelY = roundCoordinate(y);
  return html`<line class="leader" x1="${edgeX}" y1="${edgeY}" x2="${lineEnd}" y2="${labelY}"></line><text class="outside-label" text-anchor="${anchor}" x="${x}" y="${labelY}">${share}</text>`;
}

function pointAt(angle: number, radius: number): string {
  const [x, y] = coordinatesAt(angle, radius);
  return `${String(x)} ${String(y)}`;
}

function coordinatesAt(angle: number, radius: number): [number, number] {
  return [
    roundCoordinate(CENTER + radius * Math.cos(angle)),
    roundCoordinate(CENTER + radius * Math.sin(angle)),
  ];
}

function legend(slices: readonly Slice[], options: PieOptions): SafeHtml {
  return html`<table class="pie-legend">
<caption>${options.caption}</caption>
<thead><tr><th scope="col" aria-hidden="true"></th><th scope="col">${options.itemHeading}</th><th scope="col">Clicks</th><th scope="col">vs typical</th></tr></thead>
<tbody>${slices.map(legendRow)}</tbody>
</table>`;
}

function legendRow(slice: Slice): SafeHtml {
  return html`<tr><td aria-hidden="true"><span class="swatch ${slice.slot}"></span></td><th scope="row">${slice.name}</th><td>${slice.clicks}</td><td>${slice.change}</td></tr>`;
}
