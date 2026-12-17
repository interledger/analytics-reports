// The report as one self-contained HTML page: styles, fonts and logo inline,
// so the PDF renders with no network. One function per block, in reading
// order. Every figure is formatted here from the data; the LLM's prose is
// escaped by `html`.

import type { TrafficThresholds } from '../../report/traffic.js';
import type { ReportData } from '../../report/reportData.js';
import type { ServerVersion } from '../../version.js';
import type { ResolvedSections, ResolvedText } from '../figureReferences.js';
import { formatFigure } from '../format.js';
import type { TrafficMetric } from '../sections.js';
import { withArrow } from './arrow.js';
import { audience } from './audience.js';
import { visitorsChart } from './charts.js';
import { clicks } from './clicks.js';
import { html, trusted, type SafeHtml } from './html.js';
import { sources } from './sources.js';
import { topPages } from './topPages.js';

const TITLE = 'Traffic report';
const ORGANIZATION = 'Interledger Foundation';

const METRICS: readonly { metric: TrafficMetric; label: string }[] = [
  { metric: 'visitors', label: 'Visitors' },
  { metric: 'visits', label: 'Visits' },
  { metric: 'pageviews', label: 'Page views' },
  { metric: 'bounceRatePercent', label: 'Bounce rate' },
  { metric: 'avgVisitDurationSeconds', label: 'Visit duration' },
];

// The tiles compare with the baselines only; the table also with the previous
// two weeks and last year, for context.
const BASELINES = [
  { baseline: 'threeMonths', label: 'three months' },
  { baseline: 'sixMonths', label: 'six months' },
] as const;

// `against` completes each "Change" header for screen readers, which announce
// a cell's header: four plain "Change" headers would sound the same.
const TABLE_COMPARISONS = [
  {
    comparison: 'threeMonths',
    heading: 'Typical, three months',
    against: 'against the three-month typical',
  },
  {
    comparison: 'sixMonths',
    heading: 'Typical, six months',
    against: 'against the six-month typical',
  },
  {
    comparison: 'previousPeriod',
    heading: 'Previous two weeks',
    against: 'against the previous two weeks',
  },
  {
    comparison: 'lastYear',
    heading: 'Same two weeks last year',
    against: 'against the same two weeks last year',
  },
] as const;

type Comparison = (typeof TABLE_COMPARISONS)[number]['comparison'];
type Change = ReportData['traffic']['changes'][TrafficMetric][Comparison];

export interface ReportAssets {
  /** The stylesheet, with its fonts inlined. */
  css: string;
  /** The logo, an inline <svg>. */
  logoSvg: string;
}

export interface ReportPageInput {
  data: ReportData;
  sections: ResolvedSections;
  thresholds: TrafficThresholds;
  assets: ReportAssets;
  version: ServerVersion;
}

export function reportPage(input: ReportPageInput): SafeHtml {
  const { data, sections, thresholds, assets, version } = input;
  return html`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${TITLE}, ${data.siteName}, ${periodText(data)}</title>
<style>${trusted(assets.css)}</style>
</head>
<body>
${header(data, assets)}
<main>
${summary(sections)}
${keyFigures(data)}
${anomalies(data, sections)}
${chart(data)}
${comparisonTable(data)}
${sources(data)}
${topPages(data)}
${clicks(data)}
${audience(data)}
${trafficNote(sections)}
${howToRead(thresholds)}
</main>
${footer(data, version)}
</body>
</html>
`;
}

function header(data: ReportData, assets: ReportAssets): SafeHtml {
  return html`<header class="header">
<div class="logo" role="img" aria-label="${ORGANIZATION}">${trusted(assets.logoSvg)}</div>
<h1>${TITLE}</h1>
<p class="subtitle">${data.siteName}: ${periodText(data)}</p>
</header>`;
}

function summary(sections: ResolvedSections): SafeHtml {
  return html`<section class="summary">
<h2>Summary</h2>
<ul>${sections.summary.map((bullet) => html`<li>${prose(bullet)}</li>`)}</ul>
</section>`;
}

function keyFigures(data: ReportData): SafeHtml {
  return html`<section class="key-figures">
<h2>Key figures</h2>
<div class="tiles">${METRICS.map(({ metric, label }) => tile(data, metric, label))}</div>
</section>`;
}

function tile(data: ReportData, metric: TrafficMetric, label: string): SafeHtml {
  const changes = data.traffic.changes[metric];
  const lowVolume = changes.threeMonths.lowVolume || changes.sixMonths.lowVolume;
  return html`<div class="tile tile-${metric}">
<h3>${label}</h3>
<p class="value">${periodValue(data, metric)}</p>
${changes.anomaly !== null && html`<p class="badge flag">Unusual change</p>`}
${lowVolume && html`<p class="badge low-volume">Low volume</p>`}
<ul class="changes">${BASELINES.map(({ baseline, label: baselineLabel }) => html`<li>${changeLine(metric, baseline, changes[baseline])} vs ${baselineLabel}</li>`)}</ul>
</div>`;
}

function anomalies(data: ReportData, sections: ResolvedSections): SafeHtml {
  const entries = sections.anomalies.map(
    ({ metric, explanation, contextPaths }) => html`<div class="anomaly">
<h3>${anomalyHeading(data, metric)}</h3>
<p>${prose(explanation)}</p>
${contextPaths.length > 0 && html`<p class="sources">Based on: ${contextPaths.join(', ')}</p>`}
</div>`,
  );
  return html`<section class="anomalies">
<h2>Unusual changes</h2>
${entries.length === 0 ? html`<p>No unusual changes: every metric was within the usual range.</p>` : entries}
</section>`;
}

function anomalyHeading(data: ReportData, metric: TrafficMetric): SafeHtml {
  const label = labelOf(metric);
  const anomaly = data.traffic.changes[metric].anomaly;
  if (anomaly === 'up') return html`<span aria-hidden="true">▲</span> ${label}: unusual rise`;
  if (anomaly === 'down') return html`<span aria-hidden="true">▼</span> ${label}: unusual drop`;
  return html`${label}: unusual change`;
}

function chart(data: ReportData): SafeHtml {
  return html`<section class="chart-section">
<h2>Visitors over six months</h2>
${visitorsChart(data)}
</section>`;
}

function comparisonTable(data: ReportData): SafeHtml {
  return html`<section class="comparison-section">
<h2>Comparison with a typical two weeks</h2>
<table class="comparison">
<caption>Each metric in the two weeks against a typical two weeks over the last three and six months, the previous two weeks and the same two weeks last year</caption>
<thead><tr><th scope="col">Metric</th><th scope="col">This period</th>${TABLE_COMPARISONS.map(({ heading, against }) => html`<th scope="col">${heading}</th><th scope="col">Change<span class="visually-hidden"> ${against}</span></th>`)}</tr></thead>
<tbody>${METRICS.map(({ metric, label }) => comparisonRow(data, metric, label))}</tbody>
</table>
</section>`;
}

function comparisonRow(data: ReportData, metric: TrafficMetric, label: string): SafeHtml {
  const cells = TABLE_COMPARISONS.map(({ comparison }) =>
    comparisonCells(data, metric, comparison),
  );
  return html`<tr><th scope="row">${label}</th><td>${periodValue(data, metric)}</td>${cells}</tr>`;
}

// The figure of the comparison and the period's change against it.
function comparisonCells(
  data: ReportData,
  metric: TrafficMetric,
  comparison: Comparison,
): SafeHtml {
  if (hasNoData(data, comparison)) return html`<td>No data</td><td>No data</td>`;
  const figure = figureOrNoData(
    `traffic.${comparison}.${metric}`,
    data.traffic[comparison][metric],
  );
  const change = changeCell(metric, comparison, data.traffic.changes[metric][comparison]);
  return html`<td>${figure}</td><td>${change}</td>`;
}

// Umami reports days before tracking as zeros: a last year with no visits
// has no data, so its figures and changes mean nothing.
function hasNoData(data: ReportData, comparison: Comparison): boolean {
  return comparison === 'lastYear' && data.traffic.lastYear.visits === 0;
}

function changeCell(metric: TrafficMetric, comparison: Comparison, change: Change): string {
  if (change.lowVolume) return 'Low volume';
  const value = changeValue(change);
  return value === null
    ? 'No baseline'
    : formatFigure(changePath(metric, comparison, change), value);
}

function trafficNote(sections: ResolvedSections): SafeHtml {
  return html`<section class="traffic-note">
<h2>About the figures</h2>
<p>${prose(sections.trafficNote)}</p>
</section>`;
}

// The flagging rule, stated once in fixed words with the site's thresholds,
// so readers see why a metric that moved is not flagged.
function howToRead(thresholds: TrafficThresholds): SafeHtml {
  const percent = formatFigure('anomalyThresholdPercent', thresholds.anomalyThresholdPercent);
  const points = formatFigure('anomalyThresholdPoints', thresholds.anomalyThresholdPoints);
  const lowVolume = formatFigure('lowVolumeThreshold', thresholds.lowVolumeThreshold);
  return html`<section class="how-to-read">
<h2>How to read this report</h2>
<p>Each figure for the two weeks is compared with a typical two weeks: the average of the two-week blocks over the last three months, and over the last six months.</p>
<p>A change is flagged as unusual only when it is at least ${percent} (${points} for bounce rate) against both the three-month and the six-month typical two weeks, in the same direction.</p>
<p>The previous two weeks and the same two weeks last year are shown for context. They are never flagged.</p>
<p>A change is low volume, and never flagged, when either side has fewer than ${lowVolume} of the metric (fewer than ${lowVolume} visits, for bounce rate and visit duration). With so few, a change is noise, so the report gives none.</p>
<p>Lists compare each item with a typical two weeks over the last three months. An item with none in that time (no visits, views or clicks) is marked 'none in prior 3 months': it may be new, or an older item that came back.</p>
<p>Rates are the share of a page's visitors who took a step, such as clicking a form's submit button. They change in percentage points (pts), and are low volume when the page had fewer than ${lowVolume} visitors.</p>
</section>`;
}

function footer(data: ReportData, version: ServerVersion): SafeHtml {
  const collectedAt = formatFigure('collectedAt', data.collectedAt);
  return html`<footer class="footer">
<ul>${data.notes.map((note) => html`<li>${note}</li>`)}</ul>
<p>Figures from Umami, collected ${collectedAt}. Made by ${version.name} ${version.version}.</p>
</footer>`;
}

// The signed change, with an arrow for its direction.
function changeLine(metric: TrafficMetric, comparison: Comparison, change: Change): SafeHtml {
  if (change.lowVolume) return html`low volume`;
  const value = changeValue(change);
  if (value === null) return html`no baseline`;
  return withArrow(value, formatFigure(changePath(metric, comparison, change), value));
}

function periodValue(data: ReportData, metric: TrafficMetric): string {
  return figureOrNoData(`traffic.period.${metric}`, data.traffic.period[metric]);
}

// A rate is null when there were no visits.
function figureOrNoData(path: string, value: number | null): string {
  return value === null ? 'No data' : formatFigure(path, value);
}

function labelOf(metric: TrafficMetric): string {
  return METRICS.find((entry) => entry.metric === metric)?.label ?? metric;
}

function changeValue(change: Change): number | null {
  return 'percentChange' in change ? change.percentChange : change.pointChange;
}

function changePath(metric: TrafficMetric, comparison: Comparison, change: Change): string {
  const kind = 'percentChange' in change ? 'percentChange' : 'pointChange';
  return `traffic.changes.${metric}.${comparison}.${kind}`;
}

// Text from the sections: prose escaped, figures marked so they stand out.
function prose(text: ResolvedText): SafeHtml[] {
  return text.map((part) =>
    'text' in part ? html`${part.text}` : html`<span class="figure">${part.figure}</span>`,
  );
}

function periodText(data: ReportData): string {
  const from = formatFigure('period.from', data.period.from);
  const to = formatFigure('period.to', data.period.to);
  return `${from} to ${to}`;
}
