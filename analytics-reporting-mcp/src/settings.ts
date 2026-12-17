import { readFileSync } from 'node:fs';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import { errorMessage } from './errors.js';

const LOG_LEVELS = ['DEBUG', 'INFO', 'WARNING', 'ERROR'] as const;

const DEFAULT_CONFIG_FILE = 'config.yaml';
const DEFAULT_SECRETS_FILE = 'secrets.yaml';
const DEFAULT_PORT = 3000;
// Under load, one of a report's requests can take over 20 s (measured on Umami 3.5.1).
const DEFAULT_UMAMI_TIMEOUT_MS = 30_000;
// Where the image holds the repository's context folder. See the Dockerfile.
const DEFAULT_CONTEXT_DIRECTORY = '/app/context';
// Where the image holds the repository's prompts folder. See the Dockerfile.
const DEFAULT_PROMPTS_DIRECTORY = '/app/prompts';
// Where the image's Chromium is (Alpine's chromium package). See the Dockerfile.
const DEFAULT_BROWSER_PATH = '/usr/bin/chromium';
// Rendering one report takes a few seconds; this leaves room on a busy node.
const DEFAULT_RENDER_TIMEOUT_MS = 30_000;
// A newsletter can still drive traffic weeks after it is sent.
const DEFAULT_CONTEXT_LOOKBACK_DAYS = 31;
const MAX_CONTEXT_LOOKBACK_DAYS = 366;
// Below this many visits a % change is noise, so the report flags low volume instead.
const DEFAULT_LOW_VOLUME_THRESHOLD = 100;
// A change this large against both baselines is flagged for the report to
// explain. A rule of thumb that is easy to explain, not a statistical test.
const DEFAULT_ANOMALY_THRESHOLD_PERCENT = 20;
const DEFAULT_ANOMALY_THRESHOLD_POINTS = 5;
// A site key is the name of its folder in the context folder, such as interledger-org.
const SITE_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The largest delay Node timers accept; a larger value fires after about 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// Printable ASCII without spaces: a value that is valid in an HTTP header.
const HEADER_TOKEN = /^[\x21-\x7e]+$/;

const environmentSchema = z.object({
  CONFIG_FILE: z.string().min(1).default(DEFAULT_CONFIG_FILE),
  SECRETS_FILE: z.string().min(1).default(DEFAULT_SECRETS_FILE),
});

const serverSchema = z
  .object({
    transport: z.enum(['http', 'stdio']).default('http'),
    host: z.string().min(1).default('127.0.0.1'),
    port: z.number().int().min(1).max(65_535).default(DEFAULT_PORT),
    allowedHosts: z.array(z.string().min(1)).default([]),
  })
  .strict();

// The API key goes to this URL, so it must be https, except on this machine.
const umamiApiUrlSchema = z
  .url({ protocol: /^https?$/ })
  .refine((value) => {
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' || LOOPBACK_HOSTS.has(hostname);
  }, 'must use https (http is allowed only for localhost)')
  .refine((value) => {
    const { username, password } = new URL(value);
    return username === '' && password === '';
  }, 'must not contain credentials: put them in the secrets file');

const loggingSchema = z
  .object({
    level: z.enum(LOG_LEVELS).default('INFO'),
    json: z.boolean().default(false),
  })
  .strict();

const contextSchema = z
  .object({
    directory: z.string().min(1).default(DEFAULT_CONTEXT_DIRECTORY),
    lookbackDays: z
      .number()
      .int()
      .min(0)
      .max(MAX_CONTEXT_LOOKBACK_DAYS)
      .default(DEFAULT_CONTEXT_LOOKBACK_DAYS),
  })
  .strict();

const promptsSchema = z
  .object({
    directory: z.string().min(1).default(DEFAULT_PROMPTS_DIRECTORY),
  })
  .strict();

const rendererSchema = z
  .object({
    browserPath: z.string().min(1).default(DEFAULT_BROWSER_PATH),
    timeoutMs: z.number().int().positive().max(MAX_TIMEOUT_MS).default(DEFAULT_RENDER_TIMEOUT_MS),
  })
  .strict();

const siteSchema = z
  .object({
    // The name readers see, such as interledger.org. Without it, the site key.
    displayName: z.string().trim().min(1).optional(),
    websiteId: z.uuid(),
    lowVolumeThreshold: z.number().int().min(0).default(DEFAULT_LOW_VOLUME_THRESHOLD),
    anomalyThresholdPercent: z.number().positive().default(DEFAULT_ANOMALY_THRESHOLD_PERCENT),
    anomalyThresholdPoints: z.number().positive().default(DEFAULT_ANOMALY_THRESHOLD_POINTS),
    // The day the site's current event schema shipped, YYYY-MM-DD. Blocks that
    // start before it give event lists and rates no baseline.
    eventsTrackedSince: z.iso.date().optional(),
  })
  .strict();

// Required, so a config file copied before sites existed fails at start-up.
const sitesSchema = z
  .record(z.string().regex(SITE_KEY), siteSchema, {
    error: (issue) => {
      if (issue.input === undefined) {
        return 'is required: copy the sites block from config.example.yaml';
      }
      if (issue.code === 'invalid_key') {
        return 'a site key must be lowercase words joined by hyphens, like a context folder';
      }
      return undefined;
    },
  })
  .refine((sites) => Object.keys(sites).length > 0, 'must list at least one site');

const configFileSchema = z
  .object({
    logging: loggingSchema.prefault({}),
    server: serverSchema.prefault({}),
    context: contextSchema.prefault({}),
    prompts: promptsSchema.prefault({}),
    renderer: rendererSchema.prefault({}),
    sites: sitesSchema,
    umami: z
      .object({
        apiUrl: umamiApiUrlSchema,
        timeoutMs: z
          .number()
          .int()
          .positive()
          .max(MAX_TIMEOUT_MS)
          .default(DEFAULT_UMAMI_TIMEOUT_MS),
      })
      .strict(),
  })
  .strict();

const secretsFileSchema = z.object({
  umami: z.object({
    apiKey: z.string().regex(HEADER_TOKEN, 'must be printable ASCII without spaces'),
  }),
});

type ConfigFile = z.infer<typeof configFileSchema>;

export type LoggingSettings = ConfigFile['logging'];

export type ServerSettings = ConfigFile['server'];

export type ContextSettings = ConfigFile['context'];

export type PromptsSettings = ConfigFile['prompts'];

export type RendererSettings = ConfigFile['renderer'];

export type SiteSettings = z.infer<typeof siteSchema>;

/** The configured sites, by site key. */
export type SitesSettings = Readonly<Record<string, SiteSettings>>;

export interface UmamiSettings {
  apiUrl: string;
  timeoutMs: number;
  apiKey: string;
}

export interface Settings {
  logging: LoggingSettings;
  server: ServerSettings;
  context: ContextSettings;
  prompts: PromptsSettings;
  renderer: RendererSettings;
  sites: SitesSettings;
  umami: UmamiSettings;
}

export class SettingsError extends Error {
  override name = 'SettingsError';
}

export function loadSettings(environment: NodeJS.ProcessEnv = process.env): Settings {
  const { CONFIG_FILE, SECRETS_FILE } = validate(environmentSchema, environment, 'environment');
  const config = validate(configFileSchema, readYamlFile(CONFIG_FILE), CONFIG_FILE);
  const secrets = validate(secretsFileSchema, readYamlFile(SECRETS_FILE), SECRETS_FILE);
  return {
    logging: config.logging,
    server: config.server,
    context: config.context,
    prompts: config.prompts,
    renderer: config.renderer,
    sites: config.sites,
    umami: {
      apiUrl: config.umami.apiUrl,
      timeoutMs: config.umami.timeoutMs,
      apiKey: secrets.umami.apiKey,
    },
  };
}

function readYamlFile(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new SettingsError(`Cannot read ${path}: ${errorMessage(error)}`);
  }
  return parseYaml(text, path);
}

// The parser's messages quote the failing line, which can hold a secret, so
// the error names only the position.
function parseYaml(text: string, path: string): unknown {
  const document = parseDocument(text, { prettyErrors: true });
  const [firstError] = document.errors;
  if (firstError) {
    const position = firstError.linePos?.[0];
    const where = position
      ? ` at line ${String(position.line)}, column ${String(position.col)}`
      : '';
    throw new SettingsError(`${path} is not valid YAML${where}`);
  }
  return document.toJS() as unknown;
}

// Reports where each problem is, never the value, so a secret cannot leak into the logs.
function validate<T extends z.ZodType>(schema: T, input: unknown, source: string): z.infer<T> {
  const result = schema.safeParse(input, { reportInput: false });
  if (result.success) {
    return result.data;
  }
  throw new SettingsError(`${source} is not valid:\n${z.prettifyError(result.error)}`);
}
