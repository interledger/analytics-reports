import { beforeAll, describe, expect, it } from 'vitest';
import { checkSections } from '../src/render/figureReferences.js';
import type { Sections } from '../src/render/sections.js';
import type { ReportData } from '../src/report/reportData.js';
import {
  contextSource,
  exampleReportData,
  fakeUmami,
  periodFetcher,
  WINDOW_STATS,
} from './helpers.js';

const NEWSLETTER_PATH = 'example-org/newsletter/2026-11.md';

// Visitors up 30% against both baselines, everything else as usual: only
// visitors is flagged.
const fetchStats = periodFetcher({ ...WINDOW_STATS, visitors: 1_300 });

const VISITORS_ENTRY = {
  metric: 'visitors' as const,
  explanation: 'The rise coincides with the November newsletter.',
  contextPaths: [NEWSLETTER_PATH],
};

const VALID: Sections = {
  summary: [
    'Visitors rose {{traffic.changes.visitors.threeMonths.percentChange}} against a typical two weeks.',
    'Everything else was in line with a typical two weeks.',
  ],
  anomalies: [VISITORS_ENTRY],
  trafficNote: 'The figures need no caveat this time.',
};

let data: ReportData;
const context = contextSource();

// The problems checkSections lists for the sections; none when it accepts them.
function problemsOf(sections: Sections): string[] {
  const result = checkSections(sections, data, context);
  return result.ok ? [] : result.problems;
}

// Text of the given number of words, a placeholder counting as one.
function words(count: number): string {
  return ['{{traffic.period.visitors}}', ...Array<string>(count - 1).fill('word')].join(' ');
}

// VALID with its first summary bullet replaced.
function withFirstBullet(bullet: string): Sections {
  return { ...VALID, summary: [bullet, ...VALID.summary.slice(1)] };
}

beforeAll(async () => {
  data = await exampleReportData(fakeUmami({ stats: fetchStats }));
});

describe('checkSections', () => {
  it('accepts valid sections and replaces each placeholder with its formatted figure', () => {
    const result = checkSections(VALID, data, context);

    expect(result).toEqual({
      ok: true,
      sections: {
        summary: [
          [
            { text: 'Visitors rose ' },
            {
              path: 'traffic.changes.visitors.threeMonths.percentChange',
              figure: '+30.0%',
            },
            { text: ' against a typical two weeks.' },
          ],
          [{ text: 'Everything else was in line with a typical two weeks.' }],
        ],
        anomalies: [
          {
            metric: 'visitors',
            explanation: [{ text: 'The rise coincides with the November newsletter.' }],
            contextPaths: [NEWSLETTER_PATH],
          },
        ],
        trafficNote: [{ text: 'The figures need no caveat this time.' }],
      },
    });
  });

  it('resolves a placeholder to the visitors who clicked in a rate', () => {
    const result = checkSections(
      withFirstBullet('{{clicks.rates.grant.clickers}} visitors clicked to Submittable.'),
      data,
      context,
    );

    expect(result.ok && result.sections.summary[0]?.[0]).toEqual({
      path: 'clicks.rates.grant.clickers',
      figure: '0',
    });
  });

  it('resolves a placeholder to the clicks outside the top destinations and sections, and their share', async () => {
    // Six destinations and sections: the sixth, 5 of 500 clicks, is outside the top 5.
    const rows = [300, 100, 50, 30, 15, 5].map((count, index) => ({
      label: `bucket_${String(index)}`,
      count,
    }));
    const withClicks = await exampleReportData(
      fakeUmami({ stats: fetchStats, eventValues: () => Promise.resolve(rows) }),
    );

    const result = checkSections(
      withFirstBullet(
        '{{clicks.destinations.other.value}} clicks, {{clicks.destinations.other.sharePercent}}; ' +
          '{{clicks.bySection.other.value}} clicks, {{clicks.bySection.other.sharePercent}}.',
      ),
      withClicks,
      context,
    );

    expect(result.ok && result.sections.summary[0]).toEqual([
      { path: 'clicks.destinations.other.value', figure: '5' },
      { text: ' clicks, ' },
      { path: 'clicks.destinations.other.sharePercent', figure: '1.0%' },
      { text: '; ' },
      { path: 'clicks.bySection.other.value', figure: '5' },
      { text: ' clicks, ' },
      { path: 'clicks.bySection.other.sharePercent', figure: '1.0%' },
      { text: '.' },
    ]);
  });

  it('rejects a placeholder whose path is not in the data, naming the path', () => {
    const problems = problemsOf(withFirstBullet('Visitors rose {{traffic.changes.vistors}}.'));

    expect(problems).toEqual([expect.stringContaining('traffic.changes.vistors')]);
  });

  it('rejects a placeholder whose value is null, naming the path', () => {
    const lowVolume = structuredClone(data);
    lowVolume.traffic.changes.visits.sixMonths = { percentChange: null, lowVolume: true };
    const path = 'traffic.changes.visits.sixMonths.percentChange';
    const sections = withFirstBullet(`Visits changed {{${path}}}.`);

    const result = checkSections(sections, lowVolume, context);

    expect(result).toEqual({ ok: false, problems: [expect.stringContaining(path)] });
  });

  it('rejects a placeholder that leads to an object, not a value, naming the path', () => {
    const problems = problemsOf(withFirstBullet('Visitors: {{traffic.changes.visitors}}.'));

    expect(problems).toEqual([expect.stringContaining('traffic.changes.visitors')]);
  });

  it('rejects a placeholder whose value the report cannot show, naming the path', () => {
    const problems = problemsOf(withFirstBullet('The site is {{websiteId}}.'));

    expect(problems).toEqual([expect.stringContaining('websiteId')]);
  });

  it('rejects a digit outside a placeholder, naming the field', () => {
    const problems = problemsOf(withFirstBullet('Visitors went up 3 times.'));

    expect(problems).toEqual([expect.stringContaining('summary[0]')]);
  });

  it('accepts digits inside placeholders only', () => {
    const bullet = 'Visitors rose {{traffic.changes.visitors.sixMonths.percentChange}}.';

    expect(problemsOf(withFirstBullet(bullet))).toEqual([]);
  });

  it.each(['Visitors rose {{traffic.period.visitors.', 'Visitors rose traffic.period.visitors}}.'])(
    'rejects a stray brace in %s, naming the field',
    (bullet) => {
      expect(problemsOf(withFirstBullet(bullet))).toEqual([expect.stringContaining('summary[0]')]);
    },
  );

  it('rejects an anomaly entry for a metric that is not flagged, naming it', () => {
    const anomalies = [
      ...VALID.anomalies,
      { metric: 'pageviews' as const, explanation: 'Views rose a little.' },
    ];

    const problems = problemsOf({ ...VALID, anomalies });

    expect(problems).toEqual([expect.stringContaining('pageviews')]);
  });

  it('rejects sections with no anomaly entry for a flagged metric, naming it', () => {
    const problems = problemsOf({ ...VALID, anomalies: [] });

    expect(problems).toEqual([expect.stringContaining('visitors')]);
  });

  it('rejects two anomaly entries for the same metric', () => {
    const problems = problemsOf({ ...VALID, anomalies: [...VALID.anomalies, ...VALID.anomalies] });

    expect(problems).toEqual([expect.stringContaining('visitors')]);
  });

  it.each(['other-org/guide.md', 'example-org/newsletter/2026-12.md'])(
    'rejects a context path not in the report context of the site and period: %s',
    (path) => {
      const anomalies = [{ ...VISITORS_ENTRY, contextPaths: [NEWSLETTER_PATH, path] }];

      const problems = problemsOf({ ...VALID, anomalies });

      expect(problems).toEqual([expect.stringContaining(path)]);
    },
  );

  it('rejects the newsletter when it was sent before the lookback days', () => {
    const result = checkSections(VALID, data, contextSource(1));

    expect(result).toEqual({ ok: false, problems: [expect.stringContaining(NEWSLETTER_PATH)] });
  });

  it.each([
    ['one', ['Traffic was in line with a typical two weeks.']],
    ['five', Array<string>(5).fill('Traffic was in line with a typical two weeks.')],
  ])('rejects a summary of %s bullets', (_count, summary) => {
    const problems = problemsOf({ ...VALID, summary });

    expect(problems).toEqual([expect.stringContaining('summary')]);
  });

  it.each([
    ['summary[0]', withFirstBullet('  ')],
    [
      'anomalies[0].explanation',
      { ...VALID, anomalies: [{ metric: 'visitors', explanation: '' }] },
    ],
    ['trafficNote', { ...VALID, trafficNote: '' }],
  ] as [string, Sections][])('rejects an empty %s', (field, sections) => {
    expect(problemsOf(sections)).toEqual([expect.stringContaining(field)]);
  });

  it.each([
    ['summary[0]', 25, (text: string): Sections => withFirstBullet(text)],
    [
      'anomalies[0].explanation',
      60,
      (text: string): Sections => ({
        ...VALID,
        anomalies: [{ ...VISITORS_ENTRY, explanation: text }],
      }),
    ],
    ['trafficNote', 60, (text: string): Sections => ({ ...VALID, trafficNote: text })],
  ])('limits %s to %d words', (field, limit, sectionsWith) => {
    expect(problemsOf(sectionsWith(words(limit)))).toEqual([]);
    expect(problemsOf(sectionsWith(words(limit + 1)))).toEqual([expect.stringContaining(field)]);
  });

  describe('with a list in the data', () => {
    const country = {
      label: 'DE',
      name: 'Germany',
      value: 520,
      sharePercent: 41.6,
      typical: 400,
      change: { percentChange: 30, lowVolume: false, noRecentHistory: false },
    };

    // Built by hand: the audience section comes in a later task.
    function checkWithList(bullet: string) {
      const withList = {
        ...data,
        audience: { countries: { total: 1_250, items: [country] } },
      } as ReportData;
      return checkSections(withFirstBullet(bullet), withList, context);
    }

    it('resolves a placeholder to a label', () => {
      const result = checkWithList(
        '{{audience.countries.items.0.name}} led visits, with {{audience.countries.items.0.sharePercent}}.',
      );

      expect(result.ok && result.sections.summary[0]).toEqual([
        { path: 'audience.countries.items.0.name', figure: 'Germany' },
        { text: ' led visits, with ' },
        { path: 'audience.countries.items.0.sharePercent', figure: '41.6%' },
        { text: '.' },
      ]);
    });

    it('rejects a placeholder to a flag, which the report cannot show', () => {
      const result = checkWithList('{{audience.countries.items.0.change.noRecentHistory}} here.');

      expect(result.ok ? [] : result.problems).toEqual([
        expect.stringContaining(
          '{{audience.countries.items.0.change.noRecentHistory}}: the report cannot show this value.',
        ),
      ]);
    });
  });

  it('lists every problem in one result', () => {
    const sections: Sections = {
      summary: ['Visitors went up 3 times.', 'Visits: {{traffic.changes.vists}}.'],
      anomalies: [],
      trafficNote: '',
    };

    const problems = problemsOf(sections);

    expect(problems).toEqual([
      expect.stringContaining('summary[0]'),
      expect.stringContaining('traffic.changes.vists'),
      expect.stringContaining('trafficNote'),
      expect.stringContaining('visitors is flagged'),
    ]);
  });
});
