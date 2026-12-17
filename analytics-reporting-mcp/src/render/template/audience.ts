// Section 6: top countries and browser languages, by visits.

import type { ReportData } from '../../report/reportData.js';
import { html, type SafeHtml } from './html.js';
import { rankedTable } from './rankedTable.js';

const COMPARISON = 'against a typical two weeks over the last three months';

export function audience(data: ReportData): SafeHtml {
  const { countries, languages } = data.audience;
  return html`<section class="audience">
<h2>Audience</h2>
${rankedTable(countries, {
  caption: `Top countries by visits, ${COMPARISON}`,
  itemHeading: 'Country',
  valueHeading: 'Visits',
  pathPrefix: 'audience.countries',
})}
${rankedTable(languages, {
  caption: `Top browser languages by visits (the browser's setting, not the page language), ${COMPARISON}`,
  itemHeading: 'Language',
  valueHeading: 'Visits',
  pathPrefix: 'audience.languages',
})}
</section>`;
}
