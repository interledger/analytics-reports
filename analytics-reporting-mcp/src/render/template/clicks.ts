// Clicks out to other sites, by destination and by page section, as pies,
// and each conversion step as a rate of page visitors. Rates are submit
// clicks, never signups: the site doesn't record a completed signup.

import type { ClicksSection } from '../../report/clicks.js';
import type { Rate } from '../../report/rates.js';
import type { ReportData } from '../../report/reportData.js';
import { formatFigure } from '../format.js';
import { withArrow } from './arrow.js';
import { html, type SafeHtml } from './html.js';
import { LIST_COMPARISON } from './barList.js';
import { clicksPie } from './pieChart.js';

type RateStep = keyof ClicksSection['rates'];

const STEPS: readonly { step: RateStep; label: string }[] = [
  { step: 'grant', label: 'Grant pages → Submittable' },
  { step: 'newsletter', label: 'Newsletter page: submit clicks' },
  { step: 'contact', label: 'Contact page: submit clicks' },
];

export function clicks(data: ReportData): SafeHtml {
  const { destinations, bySection, rates } = data.clicks;
  return html`<section class="clicks lists">
<h2>Clicks out and conversions</h2>
${clicksPie(destinations, {
  title: 'Clicks out by destination',
  caption: `Top destinations of clicks out to other sites, ${LIST_COMPARISON}`,
  itemHeading: 'Destination',
  pathPrefix: 'clicks.destinations',
  otherName: 'All other destinations',
})}
${clicksPie(bySection, {
  title: 'Clicks out by page section',
  caption: `Clicks out to other sites by page section, ${LIST_COMPARISON}`,
  itemHeading: 'Section',
  pathPrefix: 'clicks.bySection',
  otherName: 'All other sections',
})}
${rateTiles(rates)}
<p class="clicks-note">Submit clicks are not completed signups: the site doesn't yet record a successful newsletter signup or contact message.</p>
</section>`;
}

// One tile per step, like the key figures. A hidden lead names the measure,
// which the tiles' headings leave out.
function rateTiles(rates: ClicksSection['rates']): SafeHtml {
  return html`<p class="visually-hidden">Share of visitors who took each step, ${LIST_COMPARISON}</p>
<div class="tiles rate-tiles">${STEPS.map(({ step, label }) => rateTile(rates[step], step, label))}</div>`;
}

function rateTile(rate: Rate, step: RateStep, label: string): SafeHtml {
  const path = `clicks.rates.${step}`;
  const ratePercent =
    rate.ratePercent === null ? 'No data' : formatFigure(`${path}.ratePercent`, rate.ratePercent);
  return html`<div class="tile rate-${step}">
<h3>${label}</h3>
<p class="value">${ratePercent}</p>
${rate.change.lowVolume && html`<p class="badge low-volume">Low volume</p>`}
<p class="changes">${changesLine(rate, path)}</p>
<p class="context">${formatFigure(`${path}.clickers`, rate.clickers)} of ${formatFigure(`${path}.visitors`, rate.visitors)} page visitors clicked</p>
</div>`;
}

// Without a typical rate, only "No baseline": there is nothing to compare.
// On low volume, only the typical rate: the badge already says low volume,
// and the tile gives no change.
function changesLine(rate: Rate, path: string): SafeHtml {
  if (rate.typicalRatePercent === null) return html`No baseline`;
  const typical = formatFigure(`${path}.typicalRatePercent`, rate.typicalRatePercent);
  if (rate.change.lowVolume) return html`Typical ${typical}`;
  return html`${rateChange(rate, path)} vs typical (${typical})`;
}

// The first that applies: no rate, no baseline, else the signed change in
// points.
function rateChange(rate: Rate, path: string): SafeHtml {
  const { change } = rate;
  if (rate.ratePercent === null) return html`No data`;
  if (change.pointChange === null) return html`No baseline`;
  return withArrow(
    change.pointChange,
    formatFigure(`${path}.change.pointChange`, change.pointChange),
  );
}
