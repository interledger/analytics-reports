import { readFileSync } from 'node:fs';
import { parseDocument } from 'yaml';
import { z } from 'zod';

const LOG_LEVELS = ['DEBUG', 'INFO', 'WARNING', 'ERROR'] as const;

const DEFAULT_CONFIG_FILE = 'config.yaml';
const DEFAULT_SECRETS_FILE = 'secrets.yaml';
const DEFAULT_PORT = 3000;
const DEFAULT_UMAMI_TIMEOUT_MS = 10_000;
// The largest delay Node timers accept; a larger value fires after about 1 ms.
const MAX_TIMEOUT_MS = 2_147_483_647;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// Printable ASCII without spaces: a value that is valid in an HTTP header.
export const HEADER_TOKEN = /^[\x21-\x7e]+$/;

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

// Credentials go to this URL, so it must be https, except on this machine.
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

const configFileSchema = z
  .object({
    logging: loggingSchema.prefault({}),
    server: serverSchema.prefault({}),
    umami: z
      .object({
        apiUrl: umamiApiUrlSchema,
        auth: z.enum(['login', 'apiKey']),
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

const loginSecretsSchema = z.object({
  umami: z.object({ username: z.string().min(1), password: z.string().min(1) }),
});

const apiKeySecretsSchema = z.object({
  umami: z.object({
    apiKey: z.string().regex(HEADER_TOKEN, 'must be printable ASCII without spaces'),
  }),
});

type ConfigFile = z.infer<typeof configFileSchema>;

export type LoggingSettings = ConfigFile['logging'];

export type ServerSettings = ConfigFile['server'];

export type UmamiCredentials =
  { method: 'login'; username: string; password: string } | { method: 'apiKey'; apiKey: string };

export interface UmamiSettings {
  apiUrl: string;
  timeoutMs: number;
  credentials: UmamiCredentials;
}

export interface Settings {
  logging: LoggingSettings;
  server: ServerSettings;
  umami: UmamiSettings;
}

export class SettingsError extends Error {
  override name = 'SettingsError';
}

export function loadSettings(environment: NodeJS.ProcessEnv = process.env): Settings {
  const { CONFIG_FILE, SECRETS_FILE } = validate(environmentSchema, environment, 'environment');
  const config = validate(configFileSchema, readYamlFile(CONFIG_FILE), CONFIG_FILE);
  const credentials = readCredentials(config.umami.auth, SECRETS_FILE);
  return {
    logging: config.logging,
    server: config.server,
    umami: {
      apiUrl: config.umami.apiUrl,
      timeoutMs: config.umami.timeoutMs,
      credentials,
    },
  };
}

function readCredentials(
  method: ConfigFile['umami']['auth'],
  secretsFile: string,
): UmamiCredentials {
  const secrets = readYamlFile(secretsFile);
  if (method === 'apiKey') {
    const { umami } = validate(apiKeySecretsSchema, secrets, secretsFile);
    return { method, apiKey: umami.apiKey };
  }
  const { umami } = validate(loginSecretsSchema, secrets, secretsFile);
  return { method, username: umami.username, password: umami.password };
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
