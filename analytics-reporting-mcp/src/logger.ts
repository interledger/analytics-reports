import { LOG_LEVELS, type LogLevel } from './settings.js';

export type LogFields = Record<string, unknown>;

export type Logger = Record<LogLevel, (message: string, fields?: LogFields) => void>;

export type LineWriter = (line: string) => void;

// Logs go to stderr: with the stdio transport, stdout carries the MCP messages.
const writeToStderr: LineWriter = (line) => process.stderr.write(`${line}\n`);

export function createLogger(minimumLevel: LogLevel, write: LineWriter = writeToStderr): Logger {
  const minimumRank = LOG_LEVELS.indexOf(minimumLevel);
  const logAt =
    (level: LogLevel) =>
    (message: string, fields: LogFields = {}) => {
      if (LOG_LEVELS.indexOf(level) < minimumRank) {
        return;
      }
      write(JSON.stringify({ time: new Date().toISOString(), level, message, ...fields }));
    };
  return {
    debug: logAt('debug'),
    info: logAt('info'),
    warn: logAt('warn'),
    error: logAt('error'),
  };
}
