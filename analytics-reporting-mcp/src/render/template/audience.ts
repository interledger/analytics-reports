// Top countries and browser languages, by visits.

import type { ReportData } from '../../report/reportData.js';
import { html, type SafeHtml } from './html.js';
import { barList, LIST_COMPARISON, typicalKey } from './barList.js';

export function audience(data: ReportData): SafeHtml {
  const { countries, languages } = data.audience;
  return html`<section class="audience lists">
<h2>Audience</h2>
${barList(countries, {
  caption: `Top countries by visits, ${LIST_COMPARISON}`,
  itemHeading: 'Country',
  valueHeading: 'Visits',
  pathPrefix: 'audience.countries',
})}
${barList(languages, {
  caption: `Top browser languages by visits (the browser's setting, not the page language), ${LIST_COMPARISON}`,
  itemHeading: 'Language',
  valueHeading: 'Visits',
  pathPrefix: 'audience.languages',
})}
${typicalKey([countries, languages])}
</section>`;
}
