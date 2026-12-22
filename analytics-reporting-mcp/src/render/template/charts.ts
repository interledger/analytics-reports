// Inline SVG charts. Each is an image with a title and a description that
// gives every value it draws, so a screen reader gets the whole chart. Bars
// carry their value and date as text, and the period is named in words, so
// nothing relies on color alone.

import type { ReportData } from '../../report/reportData.js';
import { formatFigure } from '../format.js';
import { html, type SafeHtml } from './html.js';
import { roundCoordinate } from './svg.js';

const WIDTH = 640;
const HEIGHT = 240;
const VALUE_LABEL_SPACE = 20;
const DATE_LABEL_SPACE = 24;
const BAR_SHARE = 0.7;
const PLOT_HEIGHT = HEIGHT - VALUE_LABEL_SPACE - DATE_LABEL_SPACE;
const PLOT_BOTTOM = HEIGHT - DATE_LABEL_SPACE;
const LABEL_GAP = 6;
const TITLE_ID = 'visitors-chart-title';
const DESC_ID = 'visitors-chart-desc';
const SHORT_DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

interface Bar {
  visitors: number;
  /** The visitors, formatted. */
  value: string;
  /** The label under the bar. */
  label: string;
  /** How the description names the bar. */
  spoken: string;
  isPeriod: boolean;
}

/** Visitors in each 2-week block before the period, then in the period. */
export function visitorsChart(data: ReportData): SafeHtml {
  const bars = barsOf(data);
  const tallest = Math.max(...bars.map((bar) => bar.visitors));
  const slot = WIDTH / bars.length;
  return html`<svg class="chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="${TITLE_ID} ${DESC_ID}"><title id="${TITLE_ID}">Visitors per two weeks</title><desc id="${DESC_ID}">${describe(bars)}</desc>${bars.map((bar, index) => drawBar(bar, index * slot, slot, tallest))}</svg>`;
}

function barsOf(data: ReportData): Bar[] {
  const blocks = data.traffic.blocks.map((block, index) => {
    const path = `traffic.blocks.${String(index)}`;
    return {
      visitors: block.visitors,
      value: formatFigure(`${path}.visitors`, block.visitors),
      label: shortDate(block.from),
      spoken: `two weeks from ${formatFigure(`${path}.from`, block.from)}`,
      isPeriod: false,
    };
  });
  const visitors = data.traffic.period.visitors;
  const period = {
    visitors,
    value: formatFigure('traffic.period.visitors', visitors),
    label: 'This period',
    spoken: `this period, from ${formatFigure('period.from', data.period.from)}`,
    isPeriod: true,
  };
  return [...blocks, period];
}

function describe(bars: readonly Bar[]): string {
  const values = bars.map((bar) => `${bar.spoken}: ${bar.value}`).join('; ');
  return `Visitors in each two weeks, oldest first: ${values}.`;
}

function drawBar(bar: Bar, slotStart: number, slot: number, tallest: number): SafeHtml {
  const width = slot * BAR_SHARE;
  const x = slotStart + (slot - width) / 2;
  const height = tallest === 0 ? 0 : (bar.visitors / tallest) * PLOT_HEIGHT;
  const y = PLOT_BOTTOM - height;
  const center = slotStart + slot / 2;
  const className = bar.isPeriod ? 'bar period' : 'bar';
  return html`<rect class="${className}" x="${roundCoordinate(x)}" y="${roundCoordinate(y)}" width="${roundCoordinate(width)}" height="${roundCoordinate(height)}"></rect><text class="value" x="${roundCoordinate(center)}" y="${roundCoordinate(y - LABEL_GAP)}">${bar.value}</text><text class="label" x="${roundCoordinate(center)}" y="${HEIGHT - LABEL_GAP}">${bar.label}</text>`;
}

function shortDate(date: string): string {
  return SHORT_DATE.format(new Date(`${date}T00:00:00Z`));
}
