import type { z } from 'zod';
import type { UmamiSettings } from '../settings.js';

export type Fetch = typeof fetch;

export type QueryParameters = Readonly<Record<string, string>>;

// How Node's fetch reports a lost connection: before the answer's headers
// arrive ('fetch failed'), or while its body is read ('terminated').
const NETWORK_FAILURE_MESSAGES: ReadonlySet<string> = new Set(['fetch failed', 'terminated']);
const FIRST_SERVER_ERROR_STATUS = 500;
export const RETRY_DELAY_MS = 1_000;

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

  get isServerError(): boolean {
    return this.status >= FIRST_SERVER_ERROR_STATUS;
  }
}

// Umami answered, but not with what its API returns.
class UnexpectedAnswerError extends Error {}

export async function requestJson(
  umami: UmamiSettings,
  path: string,
  fetchImpl: Fetch,
  query: QueryParameters = {},
): Promise<unknown> {
  const url = endpointUrl(umami.apiUrl, path);
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, value);
  }
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json', authorization: `Bearer ${umami.apiKey}` },
    // A redirect could carry the API key to another origin.
    redirect: 'manual',
    signal: AbortSignal.timeout(umami.timeoutMs),
  });
  if (!response.ok) {
    throw new UmamiHttpError(response.status, path);
  }
  return response.json();
}

// Tries the request a second time, after RETRY_DELAY_MS, when the first try
// failed in a way that may pass: a server error, a timeout or a network
// failure. Any other failure, or a second one, is thrown.
export async function retryOnceIfTransient<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (!isTransient(error)) {
      throw error;
    }
    await delay(RETRY_DELAY_MS);
    return request();
  }
}

export function parseAnswer<T extends z.ZodType>(
  schema: T,
  answer: unknown,
  message: string,
): z.infer<T> {
  const result = schema.safeParse(answer);
  if (!result.success) {
    throw new UnexpectedAnswerError(message);
  }
  return result.data;
}

// True when Umami answered, even if not with what was asked for.
export function isUmamiAnswer(error: unknown): boolean {
  return (
    error instanceof UmamiHttpError ||
    error instanceof UnexpectedAnswerError ||
    error instanceof SyntaxError
  );
}

// One sentence about a failed request, safe to log and to show: it never
// quotes a request header, and with it the API key.
export function umamiErrorMessage(error: unknown, timeoutMs: number): string {
  if (error instanceof UmamiHttpError) {
    return httpErrorMessage(error);
  }
  if (error instanceof UnexpectedAnswerError) {
    return error.message;
  }
  if (error instanceof SyntaxError) {
    return 'Umami answered with something that is not JSON.';
  }
  if (isTimeout(error)) {
    return `Umami did not answer within ${String(timeoutMs)} ms.`;
  }
  return `Umami cannot be reached: ${describeNetworkFailure(error)}.`;
}

function isTransient(error: unknown): boolean {
  const isServerError = error instanceof UmamiHttpError && error.isServerError;
  return isServerError || isTimeout(error) || isNetworkFailure(error);
}

function isTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

function isNetworkFailure(error: unknown): error is TypeError & { cause: Error } {
  return (
    error instanceof TypeError &&
    NETWORK_FAILURE_MESSAGES.has(error.message) &&
    error.cause instanceof Error
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function endpointUrl(apiUrl: string, path: string): URL {
  const base = apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`;
  return new URL(path, base);
}

function httpErrorMessage(error: UmamiHttpError): string {
  if (error.isRejection) {
    return `Umami rejected the API key (${error.message}).`;
  }
  if (error.isRedirect) {
    return `Umami answered with a redirect (${error.message}). Set apiUrl to the final URL.`;
  }
  return `Umami answered with an error (${error.message}).`;
}

// Only a network failure's cause is shown. Other errors can quote a request
// header, and with it a credential.
function describeNetworkFailure(error: unknown): string {
  if (isNetworkFailure(error)) {
    return `${error.message} (${error.cause.message})`;
  }
  return 'the request failed';
}
