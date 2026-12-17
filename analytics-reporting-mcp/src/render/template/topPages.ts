// Section 4: the most viewed pages, as raw paths in plain text (the PDF links
// nowhere), with the visits that started and ended on each.

import type { ReportData } from '../../report/reportData.js';
import { html, type SafeHtml } from './html.js';
import { LIST_COMPARISON, rankedTable } from './rankedTable.js';

export function topPages(data: ReportData): SafeHtml {
  return html`<section class="top-pages lists">
<h2>Top pages</h2>
${rankedTable(data.topPages, {
  caption: `Top pages by views, ${LIST_COMPARISON}`,
  itemHeading: 'Page',
  valueHeading: 'Views',
  pathPrefix: 'topPages',
  extraColumns: [
    { heading: 'Entries', key: 'entries' },
    { heading: 'Exits', key: 'exits' },
  ],
})}
</section>`;
}
