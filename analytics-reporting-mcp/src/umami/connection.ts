import { z } from 'zod';
import type { UmamiSettings } from '../settings.js';

export const umamiConnectionStatusSchema = z.object({
  reachable: z.boolean().describe('Umami answered over HTTP.'),
  authenticated: z.boolean().describe('Umami accepted the configured API key.'),
  apiUrl: z.string().describe('The Umami API the server is configured for.'),
  message: z.string().describe('What the probe found, in one sentence.'),
});

export type UmamiConnectionStatus = z.infer<typeof umamiConnectionStatusSchema>;

export type Fetch = typeof fetch;

const API_KEY_HEADER = 'x-umami-api-key';
const CURRENT_USER_PATH = 'me';
const currentUserResponseSchema = z.object({ user: z.object({ id: z.string().min(1) }) });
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

// Reads the current user with the API key: only a reachable Umami that accepts
// the key answers with one.
export async function checkUmamiConnection(
  umami: UmamiSettings,
  fetchImpl: Fetch = fetch,
): Promise<UmamiConnectionStatus> {
  try {
    const currentUser = await requestJson(umami, CURRENT_USER_PATH, fetchImpl);
    parseAnswer(currentUserResponseSchema, currentUser, 'Umami answered /me without a user.');
    return status(umami, true, true, 'Umami is reachable and accepted the API key.');
  } catch (error) {
    return statusFromError(umami, error);
  }
}

async function requestJson(umami: UmamiSettings, path: string, fetchImpl: Fetch): Promise<unknown> {
  const response = await fetchImpl(endpointUrl(umami.apiUrl, path), {
    headers: { accept: 'application/json', [API_KEY_HEADER]: umami.apiKey },
    // A redirect could carry the API key header to another origin.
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
    return `Umami rejected the API key (${error.message}).`;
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
