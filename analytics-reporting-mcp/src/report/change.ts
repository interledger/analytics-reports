// Change arithmetic shared by report sections: % change for counts and rates,
// point change for percentages, with the low-volume rule.

import { z } from 'zod';

export const PERCENT = 100;
const TENTHS = 10;

export const percentChangeSchema = z.object({
  percentChange: z
    .number()
    .nullable()
    .describe(
      '(period − baseline) ÷ baseline × 100, 1 decimal. Null when low volume or no baseline.',
    ),
  lowVolume: z
    .boolean()
    .describe('A side is below the low-volume threshold: flag low volume, give no % change.'),
});

export const pointChangeSchema = z.object({
  pointChange: z
    .number()
    .nullable()
    .describe('Period − baseline, in percentage points, 1 decimal. Null when low volume.'),
  lowVolume: z.boolean().describe('A side has fewer visits than the low-volume threshold.'),
});

export type PercentChange = z.infer<typeof percentChangeSchema>;
export type PointChange = z.infer<typeof pointChangeSchema>;

export function countChange(current: number, baseline: number, threshold: number): PercentChange {
  if (current < threshold || baseline < threshold) {
    return { percentChange: null, lowVolume: true };
  }
  return { percentChange: relativeChange(current, baseline), lowVolume: false };
}

export function rateChange(
  current: number | null,
  baseline: number | null,
  lowVolume: boolean,
): PercentChange {
  if (lowVolume || current === null || baseline === null) {
    return { percentChange: null, lowVolume };
  }
  return { percentChange: relativeChange(current, baseline), lowVolume: false };
}

export function pointChange(
  current: number | null,
  baseline: number | null,
  lowVolume: boolean,
): PointChange {
  if (lowVolume || current === null || baseline === null) {
    return { pointChange: null, lowVolume };
  }
  return { pointChange: roundToTenth(current - baseline), lowVolume: false };
}

export function relativeChange(current: number, baseline: number): number | null {
  return baseline === 0 ? null : roundToTenth(((current - baseline) / baseline) * PERCENT);
}

// Halves round away from zero, so −2.25 and +2.25 round to −2.3 and +2.3.
// Math.round alone would give −2.2 and +2.3.
export function roundToTenth(value: number): number {
  const rounded = Math.round(Math.abs(value) * TENTHS) / TENTHS;
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}
