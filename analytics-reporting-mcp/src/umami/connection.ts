import { z } from 'zod';
import { HEADER_TOKEN, type UmamiSettings } from '../settings.js';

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
const loginResponseSchema = z.object({ token: z.string().regex(HEADER_TOKEN) });
const currentUserResponseSchema = z.object({ user: z.object({ id: z.string().min(1) }) });
const FETCH_FAILED = 'fetch failed';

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

  get isRedirect(): boolean {
    return this.status >= 300 && this.status < 400;
  }

  get isRejection(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

// Umami answered, but not with what its API returns.
class UnexpectedAnswerError extends Error {}

// Logs in when the server is configured for login, then reads the current
// user: only a reachable Umami that accepts the credentials answers with one.
export async function checkUmamiConnection(
  umami: UmamiSettings,
  fetchImpl: Fetch = fetch,
): Promise<UmamiConnectionStatus> {
  try {
    const headers = await authenticationHeaders(umami, fetchImpl);
    const currentUser = await requestJson(umami, CURRENT_USER_PATH, { headers }, fetchImpl);
    parseAnswer(currentUserResponseSchema, currentUser, 'Umami answered /me without a user.');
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
  const { token } = parseAnswer(
    loginResponseSchema,
    response,
    'Umami answered the login without a valid token.',
  );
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
    // A redirect could carry the API key header or the login body to another origin.
    redirect: 'manual',
    signal: AbortSignal.timeout(umami.timeoutMs),
  });
  if (!response.ok) {
    throw new UmamiHttpError(response.status, path);
  }
  return response.json();
}

function parseAnswer<T extends z.ZodType>(schema: T, answer: unknown, message: string): z.infer<T> {
  const result = schema.safeParse(answer);
  if (!result.success) {
    throw new UnexpectedAnswerError(message);
  }
  return result.data;
}

function endpointUrl(apiUrl: string, path: string): URL {
  const base = apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`;
  return new URL(path, base);
}

function statusFromError(umami: UmamiSettings, error: unknown): UmamiConnectionStatus {
  if (error instanceof UmamiHttpError) {
    return status(umami, true, false, httpErrorMessage(error));
  }
  if (error instanceof UnexpectedAnswerError) {
    return status(umami, true, false, error.message);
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

function httpErrorMessage(error: UmamiHttpError): string {
  if (error.isRejection) {
    return `Umami rejected the credentials (${error.message}).`;
  }
  if (error.isRedirect) {
    return `Umami answered with a redirect (${error.message}). Set apiUrl to the final URL.`;
  }
  return `Umami answered with an error (${error.message}).`;
}

// Only a network failure's cause is shown. Other errors can quote a request
// header, and with it a credential.
function describe(error: unknown): string {
  const isNetworkFailure =
    error instanceof TypeError && error.message === FETCH_FAILED && error.cause instanceof Error;
  if (isNetworkFailure) {
    return `${FETCH_FAILED} (${(error.cause as Error).message})`;
  }
  return 'the request failed';
}
