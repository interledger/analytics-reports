import { describe, expect, it } from 'vitest';
import { loadSettings, SettingsError } from '../src/settings.js';
import { writeTempFile } from './helpers.js';

const SITES = `
sites:
  example-org:
    websiteId: 3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e
`;
const UMAMI = `
umami:
  apiUrl: https://umami.example.com/api
`;
const CONFIG = SITES + UMAMI;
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
      prompts: { directory: '/app/prompts' },
      renderer: { browserPath: '/usr/bin/chromium', timeoutMs: 30_000 },
      sites: {
        'example-org': {
          websiteId: '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e',
          lowVolumeThreshold: 100,
          anomalyThresholdPercent: 20,
          anomalyThresholdPoints: 5,
        },
      },
      umami: {
        apiUrl: 'https://umami.example.com/api',
        timeoutMs: 30_000,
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
prompts:
  directory: ../prompts
renderer:
  browserPath: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
  timeoutMs: 5000
sites:
  example-org:
    displayName: example.org
    websiteId: 3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e
    lowVolumeThreshold: 50
    anomalyThresholdPercent: 12.5
    anomalyThresholdPoints: 3
    eventsTrackedSince: 2026-09-02
  other-org:
    websiteId: 0b6f1c2d-3e4f-4a5b-9c6d-7e8f9a0b1c2d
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
    expect(settings.prompts).toEqual({ directory: '../prompts' });
    expect(settings.renderer).toEqual({
      browserPath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      timeoutMs: 5_000,
    });
    expect(settings.sites).toEqual({
      'example-org': {
        displayName: 'example.org',
        websiteId: '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e',
        lowVolumeThreshold: 50,
        anomalyThresholdPercent: 12.5,
        anomalyThresholdPoints: 3,
        eventsTrackedSince: '2026-09-02',
      },
      'other-org': {
        websiteId: '0b6f1c2d-3e4f-4a5b-9c6d-7e8f9a0b1c2d',
        lowVolumeThreshold: 100,
        anomalyThresholdPercent: 20,
        anomalyThresholdPoints: 5,
      },
    });
    expect(settings.umami).toEqual({
      apiUrl: 'https://api.umami.example.com/v1',
      timeoutMs: 500,
      apiKey: 'not-a-real-key',
    });
  });

  it('fails without sites, and says where to copy them from', () => {
    expect(() => loadSettings(environment(UMAMI, SECRETS))).toThrow(
      /is required: copy the sites block from config\.example\.yaml\s+→ at sites/,
    );
  });

  it('fails with an empty list of sites', () => {
    expect(() => loadSettings(environment(`sites: {}\n${UMAMI}`, SECRETS))).toThrow(
      /at least one site/,
    );
  });

  it('rejects a website ID that is not a UUID', () => {
    const config = CONFIG.replace('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', 'interledger.org');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/websiteId/);
  });

  it('rejects a site key that cannot be a context folder name', () => {
    const config = CONFIG.replace('example-org:', 'Example_Org:');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/like a context folder/);
  });

  it('rejects an unknown key in a site', () => {
    const config = CONFIG.replace('    websiteId:', '    threshold: 5\n    websiteId:');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/threshold/);
  });

  it('rejects an empty display name', () => {
    const config = CONFIG.replace('    websiteId:', "    displayName: ''\n    websiteId:");
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(
      /→ at sites\["example-org"\]\.displayName$/,
    );
  });

  it('rejects a negative low-volume threshold', () => {
    const config = CONFIG.replace('    websiteId:', '    lowVolumeThreshold: -1\n    websiteId:');
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/lowVolumeThreshold/);
  });

  it.each(['2026-9-2', '2026-02-30', 'September 2, 2026'])(
    'rejects eventsTrackedSince %s: it must be a date, YYYY-MM-DD',
    (value) => {
      const config = CONFIG.replace(
        '    websiteId:',
        `    eventsTrackedSince: ${value}\n    websiteId:`,
      );
      expect(() => loadSettings(environment(config, SECRETS))).toThrow(
        /→ at sites\["example-org"\]\.eventsTrackedSince$/,
      );
    },
  );

  it.each([
    ['anomalyThresholdPercent', 0],
    ['anomalyThresholdPercent', -5],
    ['anomalyThresholdPoints', 0],
    ['anomalyThresholdPoints', -1],
  ])('rejects %s %d: every change would be flagged', (key, value) => {
    const config = CONFIG.replace('    websiteId:', `    ${key}: ${String(value)}\n    websiteId:`);
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(
      new RegExp(`→ at sites\\["example-org"\\]\\.${key}$`),
    );
  });

  it('rejects an unknown key in prompts', () => {
    const config = `prompts:\n  folder: ../prompts\n${CONFIG}`;
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/"folder"[\s\S]*→ at prompts/);
  });

  it('rejects an unknown key in renderer', () => {
    const config = `renderer:\n  chromePath: /usr/bin/chrome\n${CONFIG}`;
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(
      /"chromePath"[\s\S]*→ at renderer/,
    );
  });

  it.each([0, -1])('rejects a render timeout of %d ms', (timeoutMs) => {
    const config = `renderer:\n  timeoutMs: ${String(timeoutMs)}\n${CONFIG}`;
    expect(() => loadSettings(environment(config, SECRETS))).toThrow(/renderer\.timeoutMs/);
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
