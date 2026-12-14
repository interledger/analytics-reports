import { z } from 'zod';
import type { UmamiSettings } from '../settings.js';

export const umamiConnectionStatusSchema = z.object({
  reachable: z.boolean().describe('Umami answered over HTTP.'),
  authenticated: z.boolean().describe('Umami accepted the configured credentials.'),
  apiUrl: z.string().describe('The Umami API the server is configured for.'),
  message: z.string().describe('What the probe found, in one sentence.'),
});

export type UmamiConnectionStatus = z.infer<typeof umamiConnectionStatusSchema>;

export type Fetch = typeof fetch;

const API_KEY_HEADER = 'x-umami-api-key';
const LOGIN_PATH = 'auth/login';
const CURRENT_USER_PATH = 'me';
const loginResponseSchema = z.object({ token: z.string().min(1) });

interface UmamiRequest {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

class UmamiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly step: string,
  ) {
    super(`${step} answered HTTP ${String(status)}`);
  }
}

// Logs in when the server is configured for login, then reads the current
// user: only a reachable Umami that accepts the credentials answers that.
export async function checkUmamiConnection(
  umami: UmamiSettings,
  fetchImpl: Fetch = fetch,
): Promise<UmamiConnectionStatus> {
  try {
    const headers = await authenticationHeaders(umami, fetchImpl);
    await requestJson(umami, CURRENT_USER_PATH, { headers }, fetchImpl);
    return status(umami, true, true, 'Umami is reachable and accepted the credentials.');
  } catch (error) {
    return statusFromError(umami, error);
  }
}

async function authenticationHeaders(
  umami: UmamiSettings,
  fetchImpl: Fetch,
): Promise<Record<string, string>> {
  const { credentials } = umami;
  if (credentials.method === 'apiKey') {
    return { [API_KEY_HEADER]: credentials.apiKey };
  }
  const body = JSON.stringify({ username: credentials.username, password: credentials.password });
  const response = await requestJson(
    umami,
    LOGIN_PATH,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body },
    fetchImpl,
  );
  const { token } = loginResponseSchema.parse(response);
  return { authorization: `Bearer ${token}` };
}

async function requestJson(
  umami: UmamiSettings,
  path: string,
  init: UmamiRequest,
  fetchImpl: Fetch,
): Promise<unknown> {
  const response = await fetchImpl(endpointUrl(umami.apiUrl, path), {
    ...init,
    headers: { accept: 'application/json', ...init.headers },
    signal: AbortSignal.timeout(umami.timeoutMs),
  });
  if (!response.ok) {
    throw new UmamiHttpError(response.status, path);
  }
  return response.json();
}

function endpointUrl(apiUrl: string, path: string): URL {
  const base = apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`;
  return new URL(path, base);
}

function statusFromError(umami: UmamiSettings, error: unknown): UmamiConnectionStatus {
  if (error instanceof UmamiHttpError) {
    const rejected = error.status === 401 || error.status === 403;
    const message = rejected
      ? `Umami rejected the credentials (${error.message}).`
      : `Umami answered with an error (${error.message}).`;
    return status(umami, true, false, message);
  }
  if (error instanceof z.ZodError) {
    return status(umami, true, false, 'Umami answered the login without a token.');
  }
  if (error instanceof SyntaxError) {
    return status(umami, true, false, 'Umami answered with something that is not JSON.');
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return status(
      umami,
      false,
      false,
      `Umami did not answer within ${String(umami.timeoutMs)} ms.`,
    );
  }
  return status(umami, false, false, `Umami cannot be reached: ${describe(error)}.`);
}

function status(
  umami: UmamiSettings,
  reachable: boolean,
  authenticated: boolean,
  message: string,
): UmamiConnectionStatus {
  return { reachable, authenticated, apiUrl: umami.apiUrl, message };
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
  return `${error.message}${cause}`;
}
