import { describe, expect, it } from 'vitest';
import { loadSettings, SettingsError } from '../src/settings.js';
import { writeTempFile } from './helpers.js';

const CONFIG = `
umami:
  apiUrl: https://umami.example.com/api
`;
const SECRETS = `
umami:
  apiKey: not-a-real-key
`;

function environment(config: string, secrets: string): NodeJS.ProcessEnv {
  return {
    CONFIG_FILE: writeTempFile('config.yaml', config),
    SECRETS_FILE: writeTempFile('secrets.yaml', secrets),
  };
}

describe('loadSettings', () => {
  it('applies the defaults to a minimal config', () => {
    expect(loadSettings(environment(CONFIG, SECRETS))).toEqual({
      logging: { level: 'INFO', json: false },
      server: { transport: 'http', host: '127.0.0.1', port: 3000, allowedHosts: [] },
      context: { directory: '/app/context', lookbackDays: 31 },
      umami: {
        apiUrl: 'https://umami.example.com/api',
        timeoutMs: 10_000,
        apiKey: 'not-a-real-key',
      },
    });
  });

  it('reads every setting from the config file', () => {
    const config = `
logging:
  level: DEBUG
  json: true
server:
  transport: stdio
  host: 0.0.0.0
  port: 8080
  allowedHosts: [mcp.example.com]
context:
  directory: ../context
  lookbackDays: 7
umami:
  apiUrl: https://api.umami.example.com/v1
  timeoutMs: 500
`;
    const settings = loadSettings(environment(config, SECRETS));
    expect(settings.logging).toEqual({ level: 'DEBUG', json: true });
    expect(settings.server).toEqual({
      transport: 'stdio',
      host: '0.0.0.0',
      port: 8080,
      allowedHosts: ['mcp.example.com'],
    });
    expect(settings.context).toEqual({ directory: '../context', lookbackDays: 7 });
    expect(settings.umami).toEqual({
      apiUrl: 'https://api.umami.example.com/v1',
      timeoutMs: 500,
      apiKey: 'not-a-real-key',
    });
  });

  it('rejects a log level outside DEBUG, INFO, WARNING and ERROR', () => {
    const config = `logging:\n  level: warn\n${CONFIG}`;
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/logging\.level/);
  });

  it('fails when the config file does not exist', () => {
    const env = { CONFIG_FILE: '/does/not/exist.yaml', SECRETS_FILE: '/does/not/exist.yaml' };
    expect(() => loadSettings(env)).toThrow(/Cannot read \/does\/not\/exist\.yaml/);
  });

  it('fails when the config file is not valid YAML', () => {
    expect(() => loadSettings(environment('umami: [', SECRETS))).toThrow(/not valid YAML/);
  });

  it('rejects an unknown key, so a typo does not go unnoticed', () => {
    const config = `${CONFIG}  timeout: 5\n`;
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/timeout/);
  });

  it('rejects an apiUrl with http on a remote host, where the API key would travel in clear', () => {
    const config = CONFIG.replace('https://', 'http://');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/must use https/);
  });

  it.each(['http://localhost:3000/api', 'http://127.0.0.1/api', 'http://[::1]:3000/api'])(
    'accepts http on this machine: %s',
    (apiUrl) => {
      const config = CONFIG.replace('https://umami.example.com/api', apiUrl);
      expect(loadSettings(environment(config, SECRETS)).umami.apiUrl).toBe(apiUrl);
    },
  );

  it('rejects an apiUrl with credentials in it, without printing them', () => {
    const config = CONFIG.replace('https://', 'https://reporter:url-secret@');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(
      /must not contain credentials/,
    );
    expect(() => loadSettings(environment(config, SECRETS))).not.toThrow(/url-secret/);
  });

  it('accepts the largest timeout Node timers support and rejects one more', () => {
    const withTimeout = (timeoutMs: number) => `${CONFIG}  timeoutMs: ${String(timeoutMs)}\n`;
    const largest = loadSettings(environment(withTimeout(2_147_483_647), SECRETS));
    expect(largest.umami.timeoutMs).toBe(2_147_483_647);
    expect(() => loadSettings(environment(withTimeout(2_147_483_648), SECRETS))).toThrow(
      /timeoutMs/,
    );
  });

  it('rejects an API key that is not a valid header value', () => {
    const secrets = 'umami:\n  apiKey: "line\\nbreak"\n';
    expect(() => loadSettings(environment(CONFIG, secrets))).toThrow(/umami\.apiKey/);
  });

  it('names the position of a YAML error without quoting the line', () => {
    const secrets = 'umami:\n  apiKey: [yaml-secret\n';
    let message = '';
    try {
      loadSettings(environment(CONFIG, secrets));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/secrets\.yaml is not valid YAML at line \d+, column \d+$/);
    expect(message).not.toContain('yaml-secret');
  });

  it('rejects an apiUrl that is not http or https', () => {
    const config = CONFIG.replace('https://umami.example.com/api', 'ftp://umami.example.com');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(SettingsError);
  });

  it('names a missing secret without printing the secrets', () => {
    expect(() => loadSettings(environment(CONFIG, 'umami: {}\n'))).toThrow(/umami\.apiKey/);
  });

  it('never puts a secret value in the error', () => {
    let message = '';
    try {
      loadSettings(environment(CONFIG, 'umami:\n  apiKey: 12345\n'));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/umami\.apiKey/);
    expect(message).not.toContain('12345');
  });
});
