import { pino, type DestinationStream, type Logger as PinoLogger } from 'pino';
import pretty from 'pino-pretty';
import type { LoggingSettings } from './settings.js';

const PINO_LEVELS = { debug: 20, info: 30, warning: 40, error: 50 } as const;
type PinoLevel = keyof typeof PINO_LEVELS;

export type Logger = PinoLogger<PinoLevel, true>;

// Logs go to stderr: with the stdio transport, stdout carries the MCP messages.
const STDERR_FD = 2;
const MESSAGE_KEY = 'message';
const REDACTED_KEYS = ['password', 'apiKey', 'token', 'authorization', 'x-umami-api-key'];

export function createLogger(
  settings: LoggingSettings,
  destination: DestinationStream | typeof STDERR_FD = STDERR_FD,
): Logger {
  const options = {
    level: settings.level.toLowerCase(),
    customLevels: PINO_LEVELS,
    useOnlyCustomLevels: true as const,
    messageKey: MESSAGE_KEY,
    redact: {
      paths: REDACTED_KEYS.flatMap((key) => [`["${key}"]`, `*["${key}"]`]),
      censor: '[redacted]',
    },
  };
  if (settings.json) {
    return pino({ ...options, ...jsonFormat }, jsonDestination(destination));
  }
  return pino(options, prettyDestination(destination));
}

// One JSON object per line, with the field names Google Cloud Logging reads:
// `severity` (DEBUG, INFO, WARNING, ERROR), `message` and `time`.
const jsonFormat = {
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label: string) => ({ severity: label.toUpperCase() }),
  },
};

function jsonDestination(destination: DestinationStream | typeof STDERR_FD): DestinationStream {
  if (destination === STDERR_FD) {
    return pino.destination({ fd: STDERR_FD, sync: true });
  }
  return destination;
}

function prettyDestination(destination: DestinationStream | typeof STDERR_FD): DestinationStream {
  return pretty({
    destination,
    sync: true,
    colorize: destination === STDERR_FD && process.stderr.isTTY,
    messageKey: MESSAGE_KEY,
    customLevels: Object.entries(PINO_LEVELS)
      .map(([name, value]) => `${name}:${String(value)}`)
      .join(','),
    useOnlyCustomProps: true,
    ignore: 'pid,hostname',
    translateTime: 'SYS:HH:MM:ss.l',
  });
}
