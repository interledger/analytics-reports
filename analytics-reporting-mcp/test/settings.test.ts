import { describe, expect, it } from 'vitest';
import { loadSettings, SettingsError } from '../src/settings.js';
import { writeTempFile } from './helpers.js';

const LOGIN_CONFIG = `
umami:
  apiUrl: https://umami.example.com/api
  auth: login
`;
const LOGIN_SECRETS = `
umami:
  username: reporter
  password: not-a-real-password
`;

function environment(config: string, secrets: string): NodeJS.ProcessEnv {
  return {
    CONFIG_FILE: writeTempFile('config.yaml', config),
    SECRETS_FILE: writeTempFile('secrets.yaml', secrets),
  };
}

describe('loadSettings', () => {
  it('applies the defaults to a minimal config', () => {
    expect(loadSettings(environment(LOGIN_CONFIG, LOGIN_SECRETS))).toEqual({
      logging: { level: 'INFO', json: false },
      server: { transport: 'http', host: '127.0.0.1', port: 3000, allowedHosts: [] },
      umami: {
        apiUrl: 'https://umami.example.com/api',
        timeoutMs: 10_000,
        credentials: { method: 'login', username: 'reporter', password: 'not-a-real-password' },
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
umami:
  apiUrl: https://api.umami.example.com/v1
  auth: apiKey
  timeoutMs: 500
`;
    const settings = loadSettings(environment(config, 'umami:\n  apiKey: not-a-real-key\n'));
    expect(settings.logging).toEqual({ level: 'DEBUG', json: true });
    expect(settings.server).toEqual({
      transport: 'stdio',
      host: '0.0.0.0',
      port: 8080,
      allowedHosts: ['mcp.example.com'],
    });
    expect(settings.umami).toEqual({
      apiUrl: 'https://api.umami.example.com/v1',
      timeoutMs: 500,
      credentials: { method: 'apiKey', apiKey: 'not-a-real-key' },
    });
  });

  it('rejects a log level outside DEBUG, INFO, WARNING and ERROR', () => {
    const config = `logging:\n  level: warn\n${LOGIN_CONFIG}`;
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).toThrow(/logging\.level/);
  });

  it('fails when the config file does not exist', () => {
    const env = { CONFIG_FILE: '/does/not/exist.yaml', SECRETS_FILE: '/does/not/exist.yaml' };
    expect(() => loadSettings(env)).toThrow(/Cannot read \/does\/not\/exist\.yaml/);
  });

  it('fails when the config file is not valid YAML', () => {
    expect(() => loadSettings(environment('umami: [', LOGIN_SECRETS))).toThrow(/not valid YAML/);
  });

  it('rejects an unknown key, so a typo does not go unnoticed', () => {
    const config = `${LOGIN_CONFIG}  timeout: 5\n`;
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).toThrow(/timeout/);
  });

  it('rejects an apiUrl with http on a remote host, where credentials would travel in clear', () => {
    const config = LOGIN_CONFIG.replace('https://', 'http://');
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).toThrow(/must use https/);
  });

  it.each(['http://localhost:3000/api', 'http://127.0.0.1/api', 'http://[::1]:3000/api'])(
    'accepts http on this machine: %s',
    (apiUrl) => {
      const config = LOGIN_CONFIG.replace('https://umami.example.com/api', apiUrl);
      expect(loadSettings(environment(config, LOGIN_SECRETS)).umami.apiUrl).toBe(apiUrl);
    },
  );

  it('rejects an apiUrl with credentials in it, without printing them', () => {
    const config = LOGIN_CONFIG.replace('https://', 'https://reporter:url-secret@');
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).toThrow(
      /must not contain credentials/,
    );
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).not.toThrow(/url-secret/);
  });

  it('accepts the largest timeout Node timers support and rejects one more', () => {
    const withTimeout = (timeoutMs: number) => `${LOGIN_CONFIG}  timeoutMs: ${String(timeoutMs)}\n`;
    const largest = loadSettings(environment(withTimeout(2_147_483_647), LOGIN_SECRETS));
    expect(largest.umami.timeoutMs).toBe(2_147_483_647);
    expect(() => loadSettings(environment(withTimeout(2_147_483_648), LOGIN_SECRETS))).toThrow(
      /timeoutMs/,
    );
  });

  it('rejects an API key that is not a valid header value', () => {
    const config = LOGIN_CONFIG.replace('auth: login', 'auth: apiKey');
    const secrets = 'umami:\n  apiKey: "line\\nbreak"\n';
    expect(() => loadSettings(environment(config, secrets))).toThrow(/umami\.apiKey/);
  });

  it('names the position of a YAML error without quoting the line', () => {
    const secrets = 'umami:\n  username: reporter\n  password: [yaml-secret\n';
    let message = '';
    try {
      loadSettings(environment(LOGIN_CONFIG, secrets));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/secrets\.yaml is not valid YAML at line \d+, column \d+$/);
    expect(message).not.toContain('yaml-secret');
  });

  it('rejects an apiUrl that is not http or https', () => {
    const config = LOGIN_CONFIG.replace('https://umami.example.com/api', 'ftp://umami.example.com');
    expect(() => loadSettings(environment(config, LOGIN_SECRETS))).toThrow(SettingsError);
  });

  it('names a missing secret without printing the secrets', () => {
    const secrets = 'umami:\n  username: reporter\n';
    expect(() => loadSettings(environment(LOGIN_CONFIG, secrets))).toThrow(/umami\.password/);
  });

  it('never puts a secret value in the error', () => {
    const config = LOGIN_CONFIG.replace('auth: login', 'auth: apiKey');
    let message = '';
    try {
      loadSettings(environment(config, 'umami:\n  apiKey: 12345\n'));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/umami\.apiKey/);
    expect(message).not.toContain('12345');
  });
});
