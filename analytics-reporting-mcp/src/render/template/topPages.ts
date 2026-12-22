// The most viewed pages, as raw paths in plain text (the PDF links
// nowhere), with the visits that started on each. Paths are long: each sits
// on its own line above its bar.

import type { ReportData } from '../../report/reportData.js';
import { formatFigure } from '../format.js';
import { html, type SafeHtml } from './html.js';
import { barList, LIST_COMPARISON, typicalKey } from './barList.js';

export function topPages(data: ReportData): SafeHtml {
  return html`<section class="top-pages lists">
<h2>Top pages</h2>
${barList(data.topPages, {
  caption: `Top pages by views, ${LIST_COMPARISON}`,
  itemHeading: 'Page',
  valueHeading: 'Views',
  pathPrefix: 'topPages',
  stacked: true,
  extra: {
    heading: 'Started here',
    cell: (page, path) => html`${formatFigure(`${path}.entries`, page.entries)} started here`,
  },
})}
${typicalKey()}
</section>`;
}
