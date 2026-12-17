// Caps how many Umami requests a report has in flight. One collection makes
// about 120 requests; all at once, the slowest outlast the request timeout.

import type { UmamiReader } from './reader.js';

// Measured on uwa.interledger.org (Umami 3.5.1), 121 requests: 3 in flight
// take as long in total as 6, and the slowest request takes half as long.
export const MAX_PARALLEL_UMAMI_REQUESTS = 3;

type Limit = <T>(task: () => Promise<T>) => Promise<T>;

// Every method of the reader shares one limit. Waiting requests start in call order.
export function withConcurrencyLimit(reader: UmamiReader, max: number): UmamiReader {
  const limit = concurrencyLimit(max);
  return {
    stats: (...args) => limit(() => reader.stats(...args)),
    metricRows: (...args) => limit(() => reader.metricRows(...args)),
    eventValues: (...args) => limit(() => reader.eventValues(...args)),
    eventStats: (...args) => limit(() => reader.eventStats(...args)),
  };
}

// A finished request hands its slot straight to the next waiting one, so a
// request that arrives in between can't take it too.
function concurrencyLimit(max: number): Limit {
  let running = 0;
  const waiting: (() => void)[] = [];
  const acquire = (): Promise<void> => {
    if (running < max) {
      running += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => waiting.push(resolve));
  };
  const release = () => {
    const next = waiting.shift();
    if (next === undefined) {
      running -= 1;
      return;
    }
    next();
  };
  return async (task) => {
    await acquire();
    try {
      return await task();
    } finally {
      release();
    }
  };
}
