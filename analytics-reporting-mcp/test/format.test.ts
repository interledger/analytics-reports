import { describe, expect, it } from 'vitest';
import { formatFigure } from '../src/render/format.js';

const VISITORS_CHANGE = 'traffic.changes.visitors.threeMonths.percentChange';

describe('formatFigure', () => {
  it.each([
    [12.3, '+12.3%'],
    [-4, '−4.0%'],
    [0, '0.0%'],
  ])('formats a percent change %d as %s', (value, expected) => {
    expect(formatFigure(VISITORS_CHANGE, value)).toBe(expected);
  });

  it.each([
    [1.2, '+1.2 pts'],
    [-0.5, '−0.5 pts'],
  ])('formats a point change %d as %s', (value, expected) => {
    expect(formatFigure('traffic.changes.bounceRatePercent.sixMonths.pointChange', value)).toBe(
      expected,
    );
  });

  it.each([
    'traffic.period.visitors',
    'traffic.threeMonths.visits',
    'traffic.sixMonths.pageviews',
    'traffic.period.bounces',
  ])('formats the count at %s with thousands separators', (path) => {
    expect(formatFigure(path, 1234)).toBe('1,234');
  });

  it.each([
    [83, '1m 23s'],
    [45, '45s'],
    [0, '0s'],
  ])('formats a visit duration of %d seconds as %s', (value, expected) => {
    expect(formatFigure('traffic.period.avgVisitDurationSeconds', value)).toBe(expected);
  });

  it('formats total time over an hour with hours', () => {
    expect(formatFigure('traffic.period.totaltimeSeconds', 3725)).toBe('1h 2m 5s');
  });

  it.each([
    [41.2, '41.2%'],
    [40, '40.0%'],
  ])('formats a bounce rate of %d as %s, with no sign', (value, expected) => {
    expect(formatFigure('traffic.period.bounceRatePercent', value)).toBe(expected);
  });

  it.each([
    ['period.from', '2026-12-01', 'December 1, 2026'],
    ['baselines.sixMonths.to', '2026-11-30', 'November 30, 2026'],
  ])('formats the date at %s, %s, as %s', (path, value, expected) => {
    expect(formatFigure(path, value)).toBe(expected);
  });

  it('formats the time the figures were collected, in UTC', () => {
    expect(formatFigure('collectedAt', '2026-12-14T06:30:00.000Z')).toBe(
      'December 14, 2026, 06:30 UTC',
    );
  });

  it.each([
    ['anomalyThresholdPercent', 20, '20%'],
    ['anomalyThresholdPoints', 5, '5 pts'],
    ['lowVolumeThreshold', 1000, '1,000'],
  ])('formats the site setting %s, %d, as %s', (path, value, expected) => {
    expect(formatFigure(path, value)).toBe(expected);
  });

  it.each([
    ['audience.countries.items.0.name', 'Germany'],
    ['topPages.items.0.label', '/summit/2025/'],
  ])('shows the label at %s, %s, as it is', (path, value) => {
    expect(formatFigure(path, value)).toBe(value);
  });

  it('refuses an empty label, naming the path', () => {
    expect(() => formatFigure('audience.countries.items.0.name', '')).toThrow(
      'audience.countries.items.0.name',
    );
  });

  it('refuses a number where a label belongs, naming the path', () => {
    expect(() => formatFigure('audience.countries.items.0.label', 49)).toThrow(
      'audience.countries.items.0.label',
    );
  });

  it.each([
    'audience.countries.items.0.value',
    'audience.countries.items.0.typical',
    'audience.countries.total',
    'topPages.items.0.entries',
    'topPages.items.0.exits',
    'clicks.destinations.items.0.clicks',
    'clicks.rates.grant.clickers',
  ])('formats the count at %s with thousands separators', (path) => {
    expect(formatFigure(path, 1234)).toBe('1,234');
  });

  it.each([
    ['audience.countries.items.0.sharePercent', 33.333, '33.3%'],
    ['clicks.rates.grant.ratePercent', 13, '13.0%'],
    ['clicks.rates.grant.typicalRatePercent', 12.25, '12.3%'],
  ])('formats the percentage at %s, %d, as %s, with no sign', (path, value, expected) => {
    expect(formatFigure(path, value)).toBe(expected);
  });

  it('refuses a path whose kind it does not know, naming it', () => {
    expect(() => formatFigure('traffic.period.mystery', 1)).toThrow('traffic.period.mystery');
  });

  it('refuses a number where a date belongs, naming the path', () => {
    expect(() => formatFigure('period.from', 20261201)).toThrow('period.from');
  });

  it('refuses text where a number belongs, naming the path', () => {
    expect(() => formatFigure('traffic.period.visitors', '1234')).toThrow(
      'traffic.period.visitors',
    );
  });

  it('refuses a collection time that is not ISO 8601, naming the path', () => {
    expect(() => formatFigure('collectedAt', 'this morning')).toThrow('collectedAt');
  });

  it('refuses a date that is not YYYY-MM-DD, naming the path', () => {
    expect(() => formatFigure('period.to', 'yesterday')).toThrow('period.to');
  });
});
