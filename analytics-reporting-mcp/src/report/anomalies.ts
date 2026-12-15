// Marks a metric that changed unusually, so the report explains only those.
//
// Rule: the change is at least the threshold against both baselines, in the
// same direction, and neither side is low volume. A change against one
// baseline only is not flagged: the other baseline says it is not unusual.
//
// The thresholds are a rule of thumb set per site (see settings.ts), not a
// statistical test.

export type Anomaly = 'up' | 'down';

type BaselineChange =
  | { percentChange: number | null; lowVolume: boolean }
  | { pointChange: number | null; lowVolume: boolean };

export interface ChangesAgainstBaselines {
  threeMonths: BaselineChange;
  sixMonths: BaselineChange;
}

export function flagAnomaly(changes: ChangesAgainstBaselines, threshold: number): Anomaly | null {
  const threeMonths = directionOf(changes.threeMonths, threshold);
  const sixMonths = directionOf(changes.sixMonths, threshold);
  return threeMonths === sixMonths ? threeMonths : null;
}

// The direction of a change at or over the threshold; null for a smaller,
// missing or low-volume change.
function directionOf(change: BaselineChange, threshold: number): Anomaly | null {
  const value = valueOf(change);
  if (change.lowVolume || value === null || Math.abs(value) < threshold) {
    return null;
  }
  return value > 0 ? 'up' : 'down';
}

function valueOf(change: BaselineChange): number | null {
  return 'percentChange' in change ? change.percentChange : change.pointChange;
}
