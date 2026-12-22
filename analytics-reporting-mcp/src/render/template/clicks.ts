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
${ratesTable(rates)}
<p class="clicks-note">Submit clicks are not completed signups: the site doesn't yet record a successful newsletter signup or contact message.</p>
</section>`;
}

function ratesTable(rates: ClicksSection['rates']): SafeHtml {
  return html`<table class="comparison ranked-list rates">
<caption>Share of visitors who took each step, ${LIST_COMPARISON}</caption>
<thead><tr><th scope="col">Step</th><th scope="col">Clicked</th><th scope="col">Page visitors</th><th scope="col">Rate (clicked ÷ page visitors)</th><th scope="col">Typical rate</th><th scope="col">Change (pts)</th></tr></thead>
<tbody>${STEPS.map(({ step, label }) => rateRow(rates[step], `clicks.rates.${step}`, label))}</tbody>
</table>`;
}

function rateRow(rate: Rate, path: string, label: string): SafeHtml {
  const ratePercent =
    rate.ratePercent === null ? 'No data' : formatFigure(`${path}.ratePercent`, rate.ratePercent);
  const typical =
    rate.typicalRatePercent === null
      ? 'No baseline'
      : formatFigure(`${path}.typicalRatePercent`, rate.typicalRatePercent);
  return html`<tr><th scope="row">${label}</th><td>${formatFigure(`${path}.clickers`, rate.clickers)}</td><td>${formatFigure(`${path}.visitors`, rate.visitors)}</td><td>${ratePercent}</td><td>${typical}</td><td>${rateChangeCell(rate, path)}</td></tr>`;
}

// The first that applies: low volume, no rate, no baseline, else the signed
// change in points.
function rateChangeCell(rate: Rate, path: string): SafeHtml {
  const { change } = rate;
  if (change.lowVolume) return html`Low volume`;
  if (rate.ratePercent === null) return html`No data`;
  if (change.pointChange === null) return html`No baseline`;
  return withArrow(
    change.pointChange,
    formatFigure(`${path}.change.pointChange`, change.pointChange),
  );
}
