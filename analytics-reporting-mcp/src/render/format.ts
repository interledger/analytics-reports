// Turns a figure from the report data into the text the report shows. The
// kind of figure comes from the last key of its path, so the template, not
// the LLM, decides how every number reads.

import { z } from 'zod';

export type FigureValue = number | string;

/** A figure the report cannot show: an unknown kind, or a value of the wrong type. */
export class FormatError extends Error {
  override name = 'FormatError';
}

type Formatter = (value: FigureValue, path: string) => string;

const MINUS = '−';
const LOCALE = 'en-US';
const SECONDS_SUFFIX = 'Seconds';
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const DATE_FORMAT = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: 'long',
  timeZone: 'UTC',
});

const TIME_FORMAT = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

const isoDate = z.iso.date();
const isoDateTime = z.iso.datetime();

const count = numeric((value) => value.toLocaleString(LOCALE));
const date = text((value, path) => {
  if (!isoDate.safeParse(value).success) {
    throw new FormatError(`${path} should be a date, YYYY-MM-DD, got "${value}".`);
  }
  return DATE_FORMAT.format(new Date(`${value}T00:00:00Z`));
});
const duration = numeric(durationOf);
const percentage = numeric((value) => `${value.toFixed(1)}%`);
// A list item's label or name, such as a country or a page path. Shown as
// it is: digits in a path are part of the label, not a typed figure.
const label = text((value, path) => {
  if (value === '') {
    throw new FormatError(`${path} is an empty label.`);
  }
  return value;
});
const dateTime = text((value, path) => {
  if (!isoDateTime.safeParse(value).success) {
    throw new FormatError(`${path} should be an ISO 8601 time in UTC, got "${value}".`);
  }
  const time = new Date(value);
  return `${DATE_FORMAT.format(time)}, ${TIME_FORMAT.format(time)} UTC`;
});

const FORMATTERS: Record<string, Formatter> = {
  percentChange: numeric((value) => `${signed(value)}%`),
  pointChange: numeric((value) => `${signed(value)} pts`),
  visitors: count,
  visits: count,
  pageviews: count,
  bounces: count,
  bounceRatePercent: percentage,
  // Lists.
  label,
  name: label,
  value: count,
  typical: count,
  total: count,
  entries: count,
  exits: count,
  clicks: count,
  clickers: count,
  sharePercent: percentage,
  ratePercent: percentage,
  typicalRatePercent: percentage,
  from: date,
  to: date,
  collectedAt: dateTime,
  // Site settings, for the report's note on how to read it.
  anomalyThresholdPercent: numeric((value) => `${value.toLocaleString(LOCALE)}%`),
  anomalyThresholdPoints: numeric((value) => `${value.toLocaleString(LOCALE)} pts`),
  lowVolumeThreshold: count,
};

export function formatFigure(path: string, value: FigureValue): string {
  const key = path.split('.').at(-1) ?? '';
  const format = formatterFor(key);
  if (format === undefined) {
    throw new FormatError(`No format for ${path}: its last key, "${key}", is not a known kind.`);
  }
  return format(value, path);
}

function formatterFor(key: string): Formatter | undefined {
  return FORMATTERS[key] ?? (key.endsWith(SECONDS_SUFFIX) ? duration : undefined);
}

function numeric(format: (value: number) => string): Formatter {
  return (value, path) => {
    if (typeof value !== 'number') {
      throw new FormatError(`${path} should be a number, got "${value}".`);
    }
    return format(value);
  };
}

function text(format: (value: string, path: string) => string): Formatter {
  return (value, path) => {
    if (typeof value !== 'string') {
      throw new FormatError(`${path} should be text, got ${String(value)}.`);
    }
    return format(value, path);
  };
}

// One decimal with an explicit sign. Unicode minus, not a hyphen, so screen
// readers say "minus".
function signed(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? MINUS : '';
  return `${sign}${Math.abs(value).toFixed(1)}`;
}

// 45s, 1m 23s, 1h 2m 5s: the largest unit first, leading zero units left out.
function durationOf(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  if (hours > 0) return `${String(hours)}h ${String(minutes)}m ${String(seconds)}s`;
  if (minutes > 0) return `${String(minutes)}m ${String(seconds)}s`;
  return `${String(seconds)}s`;
}
