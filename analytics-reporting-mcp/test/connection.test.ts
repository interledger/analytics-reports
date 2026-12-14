import { describe, expect, it, vi } from 'vitest';
import { checkUmamiConnection, type Fetch } from '../src/umami/connection.js';
import { umamiSettings } from './helpers.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const CURRENT_USER = { user: { id: 'user-1', username: 'reporter' } };

function requestOf(fetchMock: ReturnType<typeof vi.fn<Fetch>>, call: number) {
  const [input, init] = fetchMock.mock.calls[call] ?? [];
  const url = input instanceof Request ? input.url : (input?.toString() ?? '');
  return { url, init: init ?? {} };
}

describe('checkUmamiConnection', () => {
  it('reads the current user with the API key as a bearer token', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, CURRENT_USER));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toEqual({
      reachable: true,
      authenticated: true,
      apiUrl: 'https://umami.example.com/api',
      message: 'Umami is reachable and accepted the API key.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const me = requestOf(fetchMock, 0);
    expect(me.url).toBe('https://umami.example.com/api/me');
    expect(me.init.headers).toMatchObject({ authorization: 'Bearer not-a-real-key' });
  });

  it('reports a rejected API key as reachable but not authenticated', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(401, {}));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/rejected the API key/);
  });

  it('reports a server error as reachable but not authenticated', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(503, {}));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/HTTP 503/);
  });

  it('reports a current-user answer without a user, so unrelated JSON does not pass', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(200, { status: 'ok' }));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toBe('Umami answered /me without a user.');
  });

  it('does not follow a redirect, so the API key stays on the configured origin', async () => {
    const redirect = new Response(null, {
      status: 307,
      headers: { location: 'https://elsewhere.example.com/api/me' },
    });
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(redirect);

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(requestOf(fetchMock, 0).init.redirect).toBe('manual');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/redirect \(me answered HTTP 307\)/);
  });

  it('reports an answer that is not JSON', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(new Response('<html>'));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: true, authenticated: false });
    expect(status.message).toMatch(/not JSON/);
  });

  it('reports a network failure as not reachable', async () => {
    const cause = new Error('getaddrinfo ENOTFOUND umami.example.com');
    const fetchMock = vi
      .fn<Fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed', { cause }));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: false, authenticated: false });
    expect(status.message).toBe(
      'Umami cannot be reached: fetch failed (getaddrinfo ENOTFOUND umami.example.com).',
    );
  });

  it('reports a timeout as not reachable', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError');
    const fetchMock = vi.fn<Fetch>().mockRejectedValueOnce(timeout);

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status).toMatchObject({ reachable: false, authenticated: false });
    expect(status.message).toBe('Umami did not answer within 1000 ms.');
  });

  it('does not quote an error that is not a network failure', async () => {
    const headerError = new TypeError(
      'Headers.append: "not-a-real-key" is an invalid header value.',
    );
    const fetchMock = vi.fn<Fetch>().mockRejectedValueOnce(headerError);

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(status.message).toBe('Umami cannot be reached: the request failed.');
    expect(JSON.stringify(status)).not.toContain('not-a-real-key');
  });

  it('never puts a credential in the result', async () => {
    const fetchMock = vi.fn<Fetch>().mockResolvedValueOnce(jsonResponse(401, {}));

    const status = await checkUmamiConnection(umamiSettings, fetchMock);

    expect(JSON.stringify(status)).not.toContain('not-a-real-key');
  });
});
