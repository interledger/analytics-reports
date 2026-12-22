import { beforeAll, describe, expect, it } from 'vitest';
import type { ResolvedSections } from '../src/render/figureReferences.js';
import { loadReportAssets } from '../src/render/template/assets.js';
import { html, trusted } from '../src/render/template/html.js';
import { reportPage, type ReportPageInput } from '../src/render/template/reportPage.js';
import type { ReportData } from '../src/report/reportData.js';
import type { MetricRow } from '../src/umami/metrics.js';
import { resolve } from 'node:path';
import { exampleReportData, fakeUmami, periodFetcher, WINDOW_STATS } from './helpers.js';

const FIGURE = { path: 'traffic.changes.visitors.threeMonths.percentChange', figure: '+30.0%' };

const SECTIONS: ResolvedSections = {
  summary: [
    [{ text: 'Visitors rose ' }, FIGURE, { text: ' against a typical two weeks.' }],
    [{ text: 'Everything else was <b>in line</b>.' }],
  ],
  anomalies: [
    {
      metric: 'visitors',
      explanation: [{ text: 'The rise coincides with the November newsletter.' }],
      contextPaths: ['example-org/newsletter/2026-11.md'],
    },
  ],
  trafficNote: [{ text: 'The figures need no caveat this time.' }],
};

const THRESHOLDS = {
  lowVolumeThreshold: 100,
  anomalyThresholdPercent: 20,
  anomalyThresholdPoints: 5,
};

const ASSETS = { css: 'body { color: black; }', logoSvg: '<svg id="logo"></svg>' };
const VERSION = { name: 'analytics-reporting-mcp', version: '1.2.3' };

// Visitors up 30% against both baselines: only visitors is flagged.
let flagged: ReportData;
// Fewer visits than the low-volume threshold in every window.
let lowVolume: ReportData;
// Every list filled, in every window.
let withLists: ReportData;

const LONG_PATH = '/es/blog/2026-11-30-a-very-long-blog-post-title-that-has-to-wrap-in-the-table/';

const LIST_ROWS: Record<string, MetricRow[]> = {
  channel: [visitsRow('direct', 900), visitsRow('organicSearch', 600)],
  referrer: [visitsRow('github.com', 200)],
  utmCampaign: [visitsRow('december-newsletter', 150)],
  country: [visitsRow('DE', 500), visitsRow('US', 300)],
  language: [visitsRow('en', 700), visitsRow('es', 100)],
  path: [visitsRow('/grant/', 800), visitsRow(LONG_PATH, 300)],
  entry: [visitsRow('/grant/', 400)],
  exit: [visitsRow('/grant/', 250)],
};

// Clicks out and rates, built by hand: one item per list, and one rate each
// with a change, no page visitors, and low volume.
const CLICKS: ReportData['clicks'] = {
  destinations: {
    total: 600,
    items: [
      {
        label: 'other_external',
        name: 'Other sites',
        value: 316,
        sharePercent: 52.7,
        typical: 250,
        change: { percentChange: 26.4, lowVolume: false, noRecentHistory: false },
      },
    ],
    other: { value: 284, sharePercent: 47.3 },
  },
  bySection: {
    total: 600,
    items: [
      {
        label: 'grant',
        name: 'grant',
        value: 223,
        sharePercent: 37.2,
        typical: null,
        change: { percentChange: null, lowVolume: false, noRecentHistory: false },
      },
    ],
    other: { value: 377, sharePercent: 62.8 },
  },
  rates: {
    grant: {
      clickers: 26,
      visitors: 200,
      ratePercent: 13,
      typicalRatePercent: 11.8,
      change: { pointChange: 1.2, lowVolume: false },
    },
    newsletter: {
      clickers: 0,
      visitors: 0,
      ratePercent: null,
      typicalRatePercent: 4.5,
      change: { pointChange: null, lowVolume: true },
    },
    contact: {
      clickers: 3,
      visitors: 40,
      ratePercent: 7.5,
      typicalRatePercent: null,
      change: { pointChange: null, lowVolume: true },
    },
  },
};

function visitsRow(label: string, visits: number): MetricRow {
  return { label, pageviews: visits, visitors: visits, visits, bounces: 0, totaltimeSeconds: 0 };
}

beforeAll(async () => {
  flagged = await exampleReportData(
    fakeUmami({ stats: periodFetcher({ ...WINDOW_STATS, visitors: 1_300 }) }),
  );
  const few = { pageviews: 80, visitors: 40, visits: 50, bounces: 20, totaltimeSeconds: 3_000 };
  lowVolume = await exampleReportData(fakeUmami({ stats: () => Promise.resolve(few) }));
  withLists = await exampleReportData(
    fakeUmami({
      metricRows: (_websiteId, _range, query) =>
        Promise.resolve({ rows: LIST_ROWS[query.type] ?? [], capped: false }),
    }),
  );
});

function pageFor(input: Partial<ReportPageInput> = {}): string {
  return reportPage({
    data: flagged,
    sections: SECTIONS,
    thresholds: THRESHOLDS,
    assets: ASSETS,
    version: VERSION,
    ...input,
  }).toString();
}

// The markup of the first element with the class, up to its closing tag.
function elementWithClass(page: string, className: string, tag = 'section'): string {
  const pattern = new RegExp(`<${tag} class="[^"]*\\b${className}\\b[^"]*".*?</${tag}>`, 's');
  return pattern.exec(page)?.[0] ?? '';
}

function textOf(markup: string): string {
  return markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('html', () => {
  it('escapes text placed in it', () => {
    const prose = '<script>alert("hi")</script> & \'more\'';

    expect(html`<p>${prose}</p>`.toString()).toBe(
      '<p>&lt;script&gt;alert(&quot;hi&quot;)&lt;/script&gt; &amp; &#39;more&#39;</p>',
    );
  });

  it('leaves fragments built with html alone', () => {
    const item = html`<li>${'a < b'}</li>`;

    expect(html`<ul>${item}</ul>`.toString()).toBe('<ul><li>a &lt; b</li></ul>');
  });

  it('joins a list of fragments, escaping plain text in it', () => {
    const items = [html`<li>one</li>`, '<li>two</li>'];

    expect(html`<ul>${items}</ul>`.toString()).toBe(
      '<ul><li>one</li>&lt;li&gt;two&lt;/li&gt;</ul>',
    );
  });

  it('places nothing for null, undefined and false', () => {
    expect(html`<p>${null}${undefined}${false}</p>`.toString()).toBe('<p></p>');
  });

  it('leaves trusted markup alone', () => {
    expect(html`<div>${trusted('<svg></svg>')}</div>`.toString()).toBe('<div><svg></svg></div>');
  });
});

describe('reportPage', () => {
  it("is an English HTML page titled with the site's display name and the period", () => {
    const page = pageFor();

    expect(page).toMatch(/^<!DOCTYPE html>\s*<html lang="en">/);
    expect(page).toContain(
      '<title>Traffic report, example.org, November 30, 2026 to December 13, 2026</title>',
    );
    expect(page).toContain(
      '<p class="subtitle">example.org: November 30, 2026 to December 13, 2026</p>',
    );
  });

  it('has one h1, then the sections as h2s in reading order', () => {
    const page = pageFor();
    const headings = [...page.matchAll(/<h([12])[^>]*>(.*?)<\/h\1>/g)].map(
      ([, level, text]) => `${String(level)} ${textOf(text ?? '')}`,
    );

    expect(headings).toEqual([
      '1 Traffic report',
      '2 Summary',
      '2 Key figures',
      '2 Unusual changes',
      '2 Visitors over six months',
      '2 Top pages',
      '2 Where visitors came from',
      '2 Audience',
      '2 Clicks out and conversions',
      '2 About the figures',
      '2 How to read this report',
    ]);
  });

  it('places the stylesheet and the logo, labeled, in the header', () => {
    const page = pageFor();

    expect(page).toContain('<style>body { color: black; }</style>');
    expect(page).toContain('role="img" aria-label="Interledger Foundation"><svg id="logo"></svg>');
  });

  it('lists the summary bullets, with figures in place and prose escaped', () => {
    const summary = elementWithClass(pageFor(), 'summary');

    expect(summary).toContain(
      '<li>Visitors rose <span class="figure">+30.0%</span> against a typical two weeks.</li>',
    );
    expect(summary).toContain('<li>Everything else was &lt;b&gt;in line&lt;/b&gt;.</li>');
  });

  it('shows each metric as a tile with its period value and both changes, with arrows and signs', () => {
    const tile = textOf(elementWithClass(pageFor(), 'tile-visitors', 'div'));

    expect(tile).toContain('Visitors');
    expect(tile).toContain('1,300');
    expect(tile).toContain('▲ +30.0% vs three months');
    expect(tile).toContain('▲ +30.0% vs six months');
  });

  it('shows a drop with a down arrow and a minus sign', async () => {
    const dropped = await exampleReportData(
      fakeUmami({ stats: periodFetcher({ ...WINDOW_STATS, pageviews: 2_400 }) }),
    );

    const tile = textOf(elementWithClass(pageFor({ data: dropped }), 'tile-pageviews', 'div'));

    expect(tile).toContain('▼ −20.0% vs three months');
  });

  it('shows no change with no arrow', () => {
    const tile = textOf(elementWithClass(pageFor(), 'tile-visits', 'div'));

    expect(tile).toContain('0.0% vs three months');
    expect(tile).not.toMatch(/[▲▼]|no change/);
  });

  it('marks a flagged metric on its tile', () => {
    const page = pageFor();

    expect(textOf(elementWithClass(page, 'tile-visitors', 'div'))).toContain('Unusual change');
    expect(textOf(elementWithClass(page, 'tile-visits', 'div'))).not.toContain('Unusual change');
  });

  it('marks a low-volume change with a badge and gives no percentage', () => {
    const tile = elementWithClass(pageFor({ data: lowVolume }), 'tile-visitors', 'div');

    expect(textOf(tile)).toContain('Low volume');
    expect(textOf(elementWithClass(tile, 'changes', 'ul'))).not.toContain('%');
  });

  it('lists each anomaly with its direction, explanation and sources', () => {
    const anomalies = textOf(elementWithClass(pageFor(), 'anomalies'));

    expect(anomalies).toContain('Visitors: unusual rise');
    expect(anomalies).toContain('The rise coincides with the November newsletter.');
    expect(anomalies).toContain('example-org/newsletter/2026-11.md');
  });

  it('says there were no unusual changes when nothing is flagged', () => {
    const page = pageFor({ sections: { ...SECTIONS, anomalies: [] } });

    expect(textOf(elementWithClass(page, 'anomalies'))).toContain('No unusual changes');
  });

  it('includes the visitors chart', () => {
    expect(pageFor()).toContain('<title id="visitors-chart-title">');
  });

  it('shows the previous two weeks and last year on each tile, as context', () => {
    // Different from the previous two weeks (+30.0%), so a swap would show.
    // Each part is one unbreakable span: the line wraps only between them.
    const data = structuredClone(flagged);
    data.traffic.changes.visitors.lastYear = {
      ...data.traffic.changes.visitors.lastYear,
      percentChange: -12.5,
    };
    const tile = elementWithClass(pageFor({ data }), 'tile-visitors', 'div');

    expect(elementWithClass(tile, 'context', 'p')).toBe(
      '<p class="context">' +
        '<span class="context-part"><span aria-hidden="true">Prev 2 wks</span>' +
        '<span class="visually-hidden">Previous two weeks:</span> ' +
        '<span aria-hidden="true">▲</span> +30.0%</span> · ' +
        '<span class="context-part"><span aria-hidden="true">Last year</span>' +
        '<span class="visually-hidden">Same two weeks last year:</span> ' +
        '<span aria-hidden="true">▼</span> −12.5%</span></p>',
    );
  });

  it('says no data for last year on the tiles when Umami has none for it', async () => {
    const lastYearStart = Date.UTC(2025, 11, 1);
    const empty = { pageviews: 0, visitors: 0, visits: 0, bounces: 0, totaltimeSeconds: 0 };
    const flaggedStats = periodFetcher({ ...WINDOW_STATS, visitors: 1_300 });
    const noLastYear = await exampleReportData(
      fakeUmami({
        stats: (websiteId, range, filters) =>
          range.startAt === lastYearStart
            ? Promise.resolve(empty)
            : flaggedStats(websiteId, range, filters),
      }),
    );
    const page = pageFor({ data: noLastYear });

    for (const [metric, previous] of [
      ['visitors', 'Previous two weeks: ▲ +30.0%'],
      ['pageviews', 'Previous two weeks: 0.0%'],
    ] as const) {
      const tile = elementWithClass(page, `tile-${metric}`, 'div');
      const context = textOf(elementWithClass(tile, 'context', 'p'));
      expect(context).toContain(previous);
      expect(context).toContain('Same two weeks last year: no data');
      expect(context).not.toContain('low volume');
    }
  });

  it('says low volume in the context line instead of a change', () => {
    const tile = elementWithClass(pageFor({ data: lowVolume }), 'tile-visitors', 'div');
    const context = textOf(elementWithClass(tile, 'context', 'p'));

    expect(context).toContain('Previous two weeks: low volume');
    expect(context).toContain('Same two weeks last year: low volume');
    expect(context).not.toContain('%');
  });

  it('has no comparison table', () => {
    const page = pageFor();

    expect(page).not.toContain('comparison-section');
    expect(page).not.toContain('Comparison with a typical two weeks');
  });

  it('shows the traffic note', () => {
    expect(textOf(elementWithClass(pageFor(), 'traffic-note'))).toContain(
      'The figures need no caveat this time.',
    );
  });

  it('states the flagging rule with the site thresholds', () => {
    const note = textOf(elementWithClass(pageFor(), 'how-to-read'));

    expect(note).toContain(
      'at least 20% (5 pts for bounce rate) against both the three-month and the six-month ' +
        'typical two weeks, in the same direction',
    );
    expect(note).toContain('fewer than 100');
  });

  it('says the previous two weeks and last year are context, never flagged', () => {
    expect(textOf(elementWithClass(pageFor(), 'how-to-read'))).toContain(
      'Each tile also shows the change against the previous two weeks and the same two weeks ' +
        'last year, for context. They are never flagged.',
    );
  });

  it('states other thresholds when the site has other ones', () => {
    const thresholds = {
      lowVolumeThreshold: 1_000,
      anomalyThresholdPercent: 15,
      anomalyThresholdPoints: 2.5,
    };

    const note = textOf(elementWithClass(pageFor({ thresholds }), 'how-to-read'));

    expect(note).toContain('at least 15% (2.5 pts for bounce rate)');
    expect(note).toContain('fewer than 1,000');
  });

  it('ends with every note on the figures, when they were collected and the version', () => {
    const footer = textOf(elementWithClass(pageFor(), 'footer', 'footer'));

    for (const note of flagged.notes) {
      expect(footer).toContain(note);
    }
    expect(footer).toContain('December 14, 2026, 06:30 UTC');
    expect(footer).toContain('analytics-reporting-mcp 1.2.3');
  });

  it('shows where visitors came from as three bar lists: channels, referrers and campaigns', () => {
    const section = elementWithClass(pageFor({ data: withLists }), 'traffic-sources');

    expect(section.match(/<table class="bar-list">/g)).toHaveLength(3);

    for (const caption of [
      'Visits by channel',
      'Top referring websites by visits',
      'Top campaigns (UTM) by visits',
    ]) {
      expect(section).toContain(
        `<caption>${caption}, against a typical two weeks over the last three months</caption>`,
      );
    }
    expect(section).toContain('<th scope="row">Direct</th>');
    expect(section).toContain('<th scope="row">Search</th>');
    expect(section).toContain('<th scope="row">github.com</th>');
    expect(section).toContain('<th scope="row">december-newsletter</th>');
    expect(section.match(/class="bar-key"/g)).toHaveLength(1);
  });

  it('prints no tick key in a section whose lists have no ticks', () => {
    const page = pageFor();

    for (const section of ['top-pages', 'traffic-sources', 'audience', 'clicks']) {
      expect(elementWithClass(page, section)).not.toContain('bar-key');
    }
  });

  it('says there is no data for each empty source list', () => {
    const section = textOf(elementWithClass(pageFor(), 'traffic-sources'));

    expect(section.match(/No data for this period/g)).toHaveLength(3);
  });

  it('shows the top pages as a stacked bar list of paths, by views only', () => {
    const section = elementWithClass(pageFor({ data: withLists }), 'top-pages');
    const table = elementWithClass(section, 'stacked', 'table');

    expect(table).toContain(
      '<caption>Top pages by views, against a typical two weeks over the last three months</caption>',
    );
    expect(table).toContain(
      '<thead><tr><th scope="col">Page</th><th scope="col" aria-hidden="true"></th>' +
        '<th scope="col">Views</th><th scope="col">Share</th><th scope="col">vs typical</th>' +
        '</tr></thead>',
    );
    expect(table).toContain('<th scope="row">/grant/</th>');
    expect(table).toContain(`<th scope="row">${LONG_PATH}</th>`);
    expect(section).not.toMatch(/started here|entries|exits/i);
    expect(section).not.toContain('<a');
    expect(section.match(/class="bar-key"/g)).toHaveLength(1);
  });

  it('shows clicks out as two pies, by destination and by page section', () => {
    const section = elementWithClass(pageFor({ data: { ...flagged, clicks: CLICKS } }), 'clicks');

    expect(section.match(/<svg class="pie"/g)).toHaveLength(2);
    expect(section).toContain(
      '<title id="clicks-destinations-pie-title">Clicks out by destination</title>',
    );
    expect(section).toContain(
      '<title id="clicks-bySection-pie-title">Clicks out by page section</title>',
    );
    expect(section).toContain(
      '<caption>Top destinations of clicks out to other sites, against a typical two weeks over the last three months</caption>',
    );
    expect(section).toContain(
      '<caption>Clicks out to other sites by page section, against a typical two weeks over the last three months</caption>',
    );
    expect(section).toContain('<th scope="col">Destination</th>');
    expect(section).toContain('<th scope="col">Section</th>');
    expect(section).toContain('<th scope="row">Other sites</th><td>316</td><td><span');
    expect(section).toContain('<th scope="row">All other destinations</th><td>284</td><td><span');
    expect(section).toContain('<th scope="row">grant</th><td>223</td><td>No baseline</td>');
    expect(section).toContain('<th scope="row">All other sections</th><td>377</td><td><span');
    expect(section).not.toContain('<th scope="col">Share</th>');
    expect(section).not.toContain('bar-list');
    expect(section).not.toContain('bar-key');
  });

  it('shows each conversion step as a tile: rate, change in points, typical and counts', () => {
    const section = elementWithClass(pageFor({ data: { ...flagged, clicks: CLICKS } }), 'clicks');
    const tiles = elementWithClass(section, 'rate-tiles', 'div');
    const grant = textOf(elementWithClass(section, 'rate-grant', 'div'));
    const newsletter = elementWithClass(section, 'rate-newsletter', 'div');
    const contact = elementWithClass(section, 'rate-contact', 'div');

    expect(section).toContain(
      '<p class="visually-hidden">Share of visitors who took each step, ' +
        'against a typical two weeks over the last three months</p>',
    );
    expect(tiles).toContain('<div class="tiles rate-tiles">');
    expect(section).not.toContain('<table class="comparison ranked-list rates">');

    expect(grant).toContain('Grant pages → Submittable');
    expect(grant).toContain('13.0%');
    expect(grant).toContain('▲ +1.2 pts vs typical (11.8%)');
    expect(grant).toContain('26 of 200 page visitors clicked');
    expect(grant).not.toContain('Low volume');

    expect(newsletter).toContain('<h3>Newsletter page: submit clicks</h3>');
    expect(newsletter).toContain('<p class="value">No data</p>');
    expect(newsletter).toContain('<p class="badge low-volume">Low volume</p>');
    expect(textOf(newsletter)).toContain('0 of 0 page visitors clicked');

    expect(contact).toContain('<p class="value">7.5%</p>');
    expect(contact).toContain('<p class="badge low-volume">Low volume</p>');
  });

  it('gives only the typical rate on a low-volume tile, leaving low volume to the badge', () => {
    const section = elementWithClass(pageFor({ data: { ...flagged, clicks: CLICKS } }), 'clicks');
    const newsletter = elementWithClass(section, 'rate-newsletter', 'div');
    const contact = elementWithClass(section, 'rate-contact', 'div');

    expect(newsletter).toContain('<p class="changes">Typical 4.5%</p>');
    expect(contact).toContain('<p class="changes">No baseline</p>');
    expect(newsletter.match(/Low volume/g)).toHaveLength(1);
    expect(contact.match(/Low volume/g)).toHaveLength(1);
  });

  it('says only no baseline on a tile with no typical rate, even with enough visitors', () => {
    const contact = {
      ...CLICKS.rates.contact,
      visitors: 400,
      clickers: 30,
      change: { pointChange: null, lowVolume: false },
    };
    const clicks = { ...CLICKS, rates: { ...CLICKS.rates, contact } };
    const section = elementWithClass(pageFor({ data: { ...flagged, clicks } }), 'clicks');
    const tile = elementWithClass(section, 'rate-contact', 'div');

    expect(tile).toContain('<p class="changes">No baseline</p>');
    expect(tile).not.toContain('Low volume');
  });

  it('says submit clicks are not signups, and says signups nowhere else', () => {
    const page = pageFor({ data: { ...flagged, clicks: CLICKS } });
    const note = elementWithClass(page, 'clicks-note', 'p');

    expect(textOf(note)).toBe(
      "Submit clicks are not completed signups: the site doesn't yet record a successful " +
        'newsletter signup or contact message.',
    );
    expect(page.replace(note, '')).not.toMatch(/signup/i);
  });

  it('says there is no data for each empty clicks list, and still shows the rates', () => {
    const section = elementWithClass(pageFor(), 'clicks');

    expect(textOf(section).match(/No data for this period/g)).toHaveLength(2);
    expect(section).not.toContain('<svg class="pie"');
    expect(section.match(/<div class="tile rate-/g)).toHaveLength(3);
  });

  it('says there is no data when no page was viewed', () => {
    const section = elementWithClass(pageFor(), 'top-pages');

    expect(textOf(section)).toContain('No data for this period');
    expect(section).not.toContain('<table');
  });

  it('shows the audience as two bar lists, countries and browser languages', () => {
    const section = elementWithClass(pageFor({ data: withLists }), 'audience');

    expect(section.match(/<table class="bar-list">/g)).toHaveLength(2);

    expect(section).toContain(
      '<caption>Top countries by visits, against a typical two weeks over the last three months</caption>',
    );
    expect(section).toContain(
      '<caption>Top browser languages by visits (the browser&#39;s setting, not the page language), ' +
        'against a typical two weeks over the last three months</caption>',
    );
    expect(section).toContain('<th scope="row">Germany</th>');
    expect(section).toContain('<th scope="row">English</th>');
    expect(section.match(/class="bar-key"/g)).toHaveLength(1);
  });

  it('says there is no data for an empty list', () => {
    const section = elementWithClass(pageFor(), 'audience');

    expect(textOf(section)).toContain('No data for this period');
    expect(section).not.toContain('<table');
  });

  it('escapes a label a summary placeholder resolves to', () => {
    const label = { path: 'audience.countries.items.0.name', figure: '<script>&' };
    const sections = { ...SECTIONS, summary: [[label, { text: ' led visits.' }]] };

    const page = pageFor({ sections });

    expect(page).toContain('<span class="figure">&lt;script&gt;&amp;</span> led visits.');
    expect(page).not.toContain('<script>');
  });

  it('explains how lists compare, and that an item with no recent history may not be new', () => {
    const section = textOf(elementWithClass(pageFor(), 'how-to-read'));

    expect(section).toContain(
      'Lists compare each item with a typical two weeks over the last three months. An item ' +
        "with none in that time (no visits, views or clicks) is marked 'none before': " +
        'it may be new, or an older item that came back.',
    );
  });

  it('explains the typical tick on bar lists', () => {
    const section = textOf(elementWithClass(pageFor(), 'how-to-read'));

    expect(section).toContain(
      'In bar lists, the short dark line marks a typical two weeks over the last three months.',
    );
  });

  it('explains rates: a share of page visitors, changing in points, low volume on page visitors', () => {
    const section = textOf(elementWithClass(pageFor(), 'how-to-read'));

    expect(section).toContain(
      "Rates are the share of a page's visitors who took a step, such as clicking a form's " +
        'submit button. They change in percentage points (pts), and are low volume when the page ' +
        'had fewer than 100 visitors.',
    );
  });

  it('loads nothing from the network: no URL anywhere, with the real assets', () => {
    const assets = loadReportAssets(resolve(import.meta.dirname, '../assets'));

    expect(pageFor({ assets, data: withLists })).not.toMatch(/(https?:)?\/\/[\w.-]+\.\w+/);
  });
});
