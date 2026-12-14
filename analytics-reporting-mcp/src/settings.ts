import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { z } from 'zod';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const DEFAULT_CONFIG_FILE = 'config.yaml';
const DEFAULT_SECRETS_FILE = 'secrets.yaml';
const DEFAULT_PORT = 3000;
const DEFAULT_UMAMI_TIMEOUT_MS = 10_000;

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

const configFileSchema = z
  .object({
    logLevel: z.enum(LOG_LEVELS).default('info'),
    server: serverSchema.prefault({}),
    umami: z
      .object({
        apiUrl: z.url({ protocol: /^https?$/ }),
        auth: z.enum(['login', 'apiKey']),
        timeoutMs: z.number().int().positive().default(DEFAULT_UMAMI_TIMEOUT_MS),
      })
      .strict(),
  })
  .strict();

const loginSecretsSchema = z.object({
  umami: z.object({ username: z.string().min(1), password: z.string().min(1) }),
});

const apiKeySecretsSchema = z.object({
  umami: z.object({ apiKey: z.string().min(1) }),
});

type ConfigFile = z.infer<typeof configFileSchema>;

export type ServerSettings = ConfigFile['server'];

export type UmamiCredentials =
  { method: 'login'; username: string; password: string } | { method: 'apiKey'; apiKey: string };

export interface UmamiSettings {
  apiUrl: string;
  timeoutMs: number;
  credentials: UmamiCredentials;
}

export interface Settings {
  logLevel: LogLevel;
  server: ServerSettings;
  umami: UmamiSettings;
}

export class SettingsError extends Error {
  override name = 'SettingsError';
}

export function loadSettings(environment: NodeJS.ProcessEnv): Settings {
  const { CONFIG_FILE, SECRETS_FILE } = validate(environmentSchema, environment, 'environment');
  const config = validate(configFileSchema, readYamlFile(CONFIG_FILE), CONFIG_FILE);
  const credentials = readCredentials(config.umami.auth, SECRETS_FILE);
  return {
    logLevel: config.logLevel,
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
  try {
    return parse(text) as unknown;
  } catch (error) {
    throw new SettingsError(`${path} is not valid YAML: ${errorMessage(error)}`);
  }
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
