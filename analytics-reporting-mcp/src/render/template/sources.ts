// Section 3: where visitors came from: channels, referring websites and UTM
// campaigns, by visits.

import type { ReportData } from '../../report/reportData.js';
import { html, type SafeHtml } from './html.js';
import { LIST_COMPARISON, rankedTable } from './rankedTable.js';

export function sources(data: ReportData): SafeHtml {
  const { channels, referrers, campaigns } = data.sources;
  return html`<section class="traffic-sources lists">
<h2>Where visitors came from</h2>
${rankedTable(channels, {
  caption: `Visits by channel, ${LIST_COMPARISON}`,
  itemHeading: 'Channel',
  valueHeading: 'Visits',
  pathPrefix: 'sources.channels',
})}
${rankedTable(referrers, {
  caption: `Top referring websites by visits, ${LIST_COMPARISON}`,
  itemHeading: 'Website',
  valueHeading: 'Visits',
  pathPrefix: 'sources.referrers',
})}
${rankedTable(campaigns, {
  caption: `Top campaigns (UTM) by visits, ${LIST_COMPARISON}`,
  itemHeading: 'Campaign',
  valueHeading: 'Visits',
  pathPrefix: 'sources.campaigns',
})}
</section>`;
}
