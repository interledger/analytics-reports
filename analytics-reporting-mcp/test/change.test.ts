import { describe, expect, it } from 'vitest';
import {
  countChange,
  pointChange,
  rateChange,
  relativeChange,
  roundToTenth,
} from '../src/report/change.js';

describe('roundToTenth', () => {
  it('rounds halves away from zero', () => {
    expect(roundToTenth(-2.25)).toBe(-2.3);
    expect(roundToTenth(2.25)).toBe(2.3);
  });

  it('never returns -0', () => {
    expect(Object.is(roundToTenth(-0.04), 0)).toBe(true);
  });
});

describe('relativeChange', () => {
  it('gives the % change against the baseline', () => {
    expect(relativeChange(120, 100)).toBe(20);
  });

  it('gives null against a baseline of 0', () => {
    expect(relativeChange(5, 0)).toBeNull();
  });
});

describe('countChange', () => {
  it('flags low volume when a side is under the threshold', () => {
    expect(countChange(50, 200, 100)).toEqual({ percentChange: null, lowVolume: true });
  });

  it('gives the % change when both sides reach the threshold', () => {
    expect(countChange(300, 200, 100)).toEqual({ percentChange: 50, lowVolume: false });
  });
});

describe('rateChange', () => {
  it('gives no % change for low volume or a missing side', () => {
    expect(rateChange(60, 50, true)).toEqual({ percentChange: null, lowVolume: true });
    expect(rateChange(null, 50, false)).toEqual({ percentChange: null, lowVolume: false });
  });

  it('gives the % change otherwise', () => {
    expect(rateChange(60, 50, false)).toEqual({ percentChange: 20, lowVolume: false });
  });
});

describe('pointChange', () => {
  it('gives the difference in points, 1 decimal', () => {
    expect(pointChange(40, 35.5, false)).toEqual({ pointChange: 4.5, lowVolume: false });
  });

  it('gives no change for low volume or a missing side', () => {
    expect(pointChange(40, 35.5, true)).toEqual({ pointChange: null, lowVolume: true });
    expect(pointChange(40, null, false)).toEqual({ pointChange: null, lowVolume: false });
  });
});
