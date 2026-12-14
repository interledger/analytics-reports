import type { z } from 'zod';
import type { UmamiSettings } from '../settings.js';

export type Fetch = typeof fetch;

export type QueryParameters = Readonly<Record<string, string>>;

const FETCH_FAILED = 'fetch failed';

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
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return `Umami did not answer within ${String(timeoutMs)} ms.`;
  }
  return `Umami cannot be reached: ${describeNetworkFailure(error)}.`;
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
  const isNetworkFailure =
    error instanceof TypeError && error.message === FETCH_FAILED && error.cause instanceof Error;
  if (isNetworkFailure) {
    return `${FETCH_FAILED} (${(error.cause as Error).message})`;
  }
  return 'the request failed';
}
