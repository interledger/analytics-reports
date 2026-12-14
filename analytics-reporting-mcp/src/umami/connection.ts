import { z } from 'zod';
import type { UmamiSettings } from '../settings.js';
import {
  isUmamiAnswer,
  parseAnswer,
  requestJson,
  umamiErrorMessage,
  type Fetch,
} from './client.js';

export type { Fetch } from './client.js';

export const umamiConnectionStatusSchema = z.object({
  reachable: z.boolean().describe('Umami answered over HTTP.'),
  authenticated: z.boolean().describe('Umami accepted the configured API key.'),
  apiUrl: z.string().describe('The Umami API the server is configured for.'),
  message: z.string().describe('What the probe found, in one sentence.'),
});

export type UmamiConnectionStatus = z.infer<typeof umamiConnectionStatusSchema>;

const CURRENT_USER_PATH = 'me';
const currentUserResponseSchema = z.object({ user: z.object({ id: z.string().min(1) }) });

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
    return status(umami, isUmamiAnswer(error), false, umamiErrorMessage(error, umami.timeoutMs));
  }
}

function status(
  umami: UmamiSettings,
  reachable: boolean,
  authenticated: boolean,
  message: string,
): UmamiConnectionStatus {
  return { reachable, authenticated, apiUrl: umami.apiUrl, message };
}
