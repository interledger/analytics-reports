import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/logger.js';
import type { LoggingSettings } from '../src/settings.js';
import { memoryDestination } from './helpers.js';

function logWith(settings: LoggingSettings) {
  const destination = memoryDestination();
  return { logger: createLogger(settings, destination), lines: destination.lines };
}

function parsed(lines: string[]): Record<string, unknown>[] {
  return lines.map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe('createLogger with json', () => {
  it('writes one JSON object per line, with severity, message, time and fields', () => {
    const { logger, lines } = logWith({ level: 'INFO', json: true });

    logger.info({ port: 3000 }, 'Listening');

    expect(parsed(lines)).toEqual([
      { severity: 'INFO', time: expect.any(String) as unknown, port: 3000, message: 'Listening' },
    ]);
  });

  it('names the levels DEBUG, INFO, WARNING and ERROR', () => {
    const { logger, lines } = logWith({ level: 'DEBUG', json: true });

    logger.debug('a');
    logger.info('b');
    logger.warning('c');
    logger.error('d');

    expect(parsed(lines).map((entry) => entry.severity)).toEqual([
      'DEBUG',
      'INFO',
      'WARNING',
      'ERROR',
    ]);
  });

  it('drops entries below the configured level', () => {
    const { logger, lines } = logWith({ level: 'WARNING', json: true });

    logger.debug('a');
    logger.info('b');
    logger.warning('c');
    logger.error('d');

    expect(parsed(lines).map((entry) => entry.message)).toEqual(['c', 'd']);
  });

  it('serializes an error with its message and stack', () => {
    const { logger, lines } = logWith({ level: 'INFO', json: true });

    logger.error({ err: new Error('boom') }, 'Failed');

    expect(parsed(lines)[0]?.err).toMatchObject({ type: 'Error', message: 'boom' });
  });

  it('redacts credentials in the fields', () => {
    const { logger, lines } = logWith({ level: 'INFO', json: true });

    logger.info({ password: 'p', umami: { apiKey: 'k' }, headers: { authorization: 'b' } }, 'x');

    expect(parsed(lines)[0]).toMatchObject({
      password: '[redacted]',
      umami: { apiKey: '[redacted]' },
      headers: { authorization: '[redacted]' },
    });
  });
});

describe('createLogger without json', () => {
  it('writes readable lines with the level name and the fields', () => {
    const { logger, lines } = logWith({ level: 'INFO', json: false });

    logger.warning({ port: 3000 }, 'Careful');

    expect(lines[0]).toMatch(/^\[\d{2}:\d{2}:\d{2}\.\d{3}\] WARNING: Careful$/);
    expect(lines[1]).toBe('    port: 3000');
  });
});
