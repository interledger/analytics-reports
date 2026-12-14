import { describe, expect, it, vi } from 'vitest';
import { checkUmamiConnection, type Fetch } from '../src/umami/connection.js';
import { apiKeySettings, loginSettings } from './helpers.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function requestOf(fetchMock: ReturnType<typeof vi.fn<Fetch>>, call: number) {
  const [input, init] = fetchMock.mock.calls[call] ?? [];
  const url = input instanceof Request ? input.url : (input?.toString() ?? '');
  return { url, init: init ?? {} };
}

describe('checkUmamiConnection', () => {
  it('logs in, then reads the current user with the token', async () => {
    const fetchMock = vi
      .fn<Fetch>()
      .mockResolvedValueOnce(jsonResponse(200, { token: 'session-token' }))
      .mockResolvedValueOnce(jsonResponse(200, { id: 'user-1' }));

    const status = await checkUmamiConnection(loginSettings, fetchMock);

    expect(status).toEqual({
      reachable: true,
      authenticated: true,
      apiUrl: 'https://umami.example.com/api',
      message: 'Umami is reachable and accepted the credentials.',
    });
    const login = requestOf(fetchMock, 0);
    expect(login.url).toBe('https://umami.example.com/api/auth/login');
    expect(login.init.method).toBe('POST');
    expect(JSON.parse(login.init.body as string)).toEqual({
      username: 'reporter',
      password: 'not-a-real-password',
    });
    const me = requestOf(fetchMock, 1);
    expect(me.url).toBe('https://umami.example.com/api/me');
    expect(me.init.headers).toMatchObject({ authorization: 'Bearer session-token' });
  });

  it('sends the API key header and does not log in', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, { id: 'user-1' }));

    const status = await checkUmamiConnection(apiKeySettings, fetchMock);

    expect(status.authenticated).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const me = requestOf(fetchMock, 0);
    expect(me.url).toBe('https://api.umami.example.com/v1/me');
    expect(me.init.headers).toMatchObject({ 'x-umami-api-key': 'not-a-real-key' });
  });

  it('reports rejected credentials as reachable but not authenticated', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(401, {}));

    const status = await checkUmamiConnection(loginSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/rejected the credentials/);
  });

  it('reports a server error as reachable but not authenticated', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(503, {}));

    const status = await checkUmamiConnection(apiKeySettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/HTTP 503/);
  });

  it('reports a login answer without a token', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, {}));

    const status = await checkUmamiConnection(loginSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/without a token/);
  });

  it('reports an answer that is not JSON', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(new Response('<html>'));

    const status = await checkUmamiConnection(apiKeySettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/not JSON/);
  });

  it('reports a network failure as not reachable', async () => {
    const cause = new Error('getaddrinfo ENOTFOUND umami.example.com');
    const fetchMock = vi
      .fn<Fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed', { cause }));

    const status = await checkUmamiConnection(apiKeySettings, fetchMock);

    expect(status).toMatchObject({ reachable: false, authenticated: false });
    expect(status.message).toBe(
      'Umami cannot be reached: fetch failed (getaddrinfo ENOTFOUND umami.example.com).',
    );
  });

  it('reports a timeout as not reachable', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError');
    const fetchMock = vi.fn<Fetch>().mockRejectedValueOnce(timeout);

    const status = await checkUmamiConnection(apiKeySettings, fetchMock);

    expect(status).toMatchObject({ reachable: false, authenticated: false });
    expect(status.message).toBe('Umami did not answer within 1000 ms.');
  });

  it('never puts a credential in the result', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(401, {}));

    const status = await checkUmamiConnection(loginSettings, fetchMock);

    expect(JSON.stringify(status)).not.toContain('not-a-real-password');
  });
});
