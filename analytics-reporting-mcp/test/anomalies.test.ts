import { describe, expect, it } from 'vitest';
import { flagAnomaly } from '../src/report/anomalies.js';

const THRESHOLD = 20;

const percent = (percentChange: number | null, lowVolume = false) => ({
  percentChange,
  lowVolume,
});
const points = (pointChange: number | null, lowVolume = false) => ({ pointChange, lowVolume });

describe('flagAnomaly', () => {
  it('flags up when the change is over the threshold against both baselines', () => {
    const changes = { threeMonths: percent(25), sixMonths: percent(25) };
    expect(flagAnomaly(changes, THRESHOLD)).toBe('up');
  });

  it('flags down when the drop is over the threshold against both baselines', () => {
    const changes = { threeMonths: percent(-30), sixMonths: percent(-21) };
    expect(flagAnomaly(changes, THRESHOLD)).toBe('down');
  });

  it('flags nothing when only one baseline is over the threshold', () => {
    const changes = { threeMonths: percent(25), sixMonths: percent(10) };
    expect(flagAnomaly(changes, THRESHOLD)).toBeNull();
  });

  it('flags nothing when the change is up against one baseline and down against the other', () => {
    const changes = { threeMonths: percent(25), sixMonths: percent(-25) };
    expect(flagAnomaly(changes, THRESHOLD)).toBeNull();
  });

  it.each([
    { threeMonths: percent(null, true), sixMonths: percent(50) },
    { threeMonths: percent(50), sixMonths: percent(null, true) },
  ])('flags nothing when either side is low volume', (changes) => {
    expect(flagAnomaly(changes, THRESHOLD)).toBeNull();
  });

  it('flags nothing when a baseline is zero, so the change is null', () => {
    const changes = { threeMonths: percent(null), sixMonths: percent(50) };
    expect(flagAnomaly(changes, THRESHOLD)).toBeNull();
  });

  it('flags a change exactly at the threshold', () => {
    const changes = { threeMonths: percent(-20), sixMonths: percent(-20) };
    expect(flagAnomaly(changes, THRESHOLD)).toBe('down');
  });

  it('reads a point change for the bounce rate, against a points threshold', () => {
    const changes = { threeMonths: points(5), sixMonths: points(6.2) };
    expect(flagAnomaly(changes, 5)).toBe('up');
    expect(flagAnomaly(changes, 6)).toBeNull();
  });
});
