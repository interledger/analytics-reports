import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { Browser } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchBrowser, renderPdf } from '../src/render/pdf.js';
import { loadReportAssets } from '../src/render/template/assets.js';

// These tests drive a real Chrome or Chromium. The path comes from the
// environment here only, so a missing browser fails the tests instead of
// skipping them.
function browserPath(): string {
  const path = process.env.BROWSER_PATH;
  if (path === undefined || path === '') {
    throw new Error(
      'Set BROWSER_PATH to a Chrome or Chromium binary to run the PDF tests, for example: ' +
        'BROWSER_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test',
    );
  }
  return path;
}

const TIMEOUT_MS = 20_000;
const TEST_TIMEOUT_MS = 30_000;
const PAGE = `<!DOCTYPE html><html lang="en"><head><title>Test report</title></head>
<body><h1>Test report</h1><h2>Summary</h2><p>Text.</p><h2>Details</h2><p>More text.</p></body></html>`;

function settings(timeoutMs = TIMEOUT_MS) {
  return { browserPath: browserPath(), timeoutMs };
}

function pdfText(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString('latin1');
}

// Launches the real browser and keeps it, so a test can check it was closed.
function recordingLaunch() {
  const browsers: Browser[] = [];
  const launch = async (path: string, timeoutMs: number) => {
    const browser = await launchBrowser(path, timeoutMs);
    browsers.push(browser);
    return browser;
  };
  return Object.assign(launch, { browsers });
}

describe('renderPdf', () => {
  it(
    'prints a tagged PDF with an outline and its page count',
    async () => {
      const { pdf, pageCount } = await renderPdf(PAGE, settings());

      const text = pdfText(pdf);
      expect(text.startsWith('%PDF-')).toBe(true);
      expect(text).toContain('/StructTreeRoot');
      expect(text).toContain('/Outlines');
      expect(pageCount).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'counts every page of a longer report',
    async () => {
      const breaks = '<h2 style="break-before: page">Next</h2>'.repeat(2);

      const { pageCount } = await renderPdf(
        PAGE.replace('</body>', `${breaks}</body>`),
        settings(),
      );

      expect(pageCount).toBe(3);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'embeds the brand font from the inlined stylesheet',
    async () => {
      const { css } = loadReportAssets(resolve(import.meta.dirname, '../assets'));
      const page = PAGE.replace('</head>', `<style>${css}</style></head>`);

      const { pdf } = await renderPdf(page, settings());

      expect(pdfText(pdf)).toContain('Poppins');
    },
    TEST_TIMEOUT_MS,
  );

  describe('with a page that loads a URL', () => {
    let server: Server;
    let requests = 0;

    beforeAll(async () => {
      server = createServer((_request, response) => {
        requests += 1;
        response.end('');
      });
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    });

    afterAll(async () => {
      await new Promise((done) => server.close(done));
    });

    it(
      'blocks the request and still prints the page',
      async () => {
        const { port } = server.address() as AddressInfo;
        const url = `http://127.0.0.1:${String(port)}`;
        const page = PAGE.replace(
          '</body>',
          `<img src="${url}/pixel.png" alt=""><link rel="stylesheet" href="${url}/x.css"></body>`,
        );

        const { pdf } = await renderPdf(page, settings());

        expect(pdfText(pdf).startsWith('%PDF-')).toBe(true);
        expect(requests).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  it(
    'closes the browser after a render',
    async () => {
      const launch = recordingLaunch();

      await renderPdf(PAGE, settings(), launch);

      expect(launch.browsers).toHaveLength(1);
      expect(launch.browsers[0]?.connected).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'starts Chromium without its sandbox, which a container without user namespaces cannot start',
    async () => {
      const launch = recordingLaunch();

      await renderPdf(PAGE, settings(), launch);

      expect(launch.browsers[0]?.process()?.spawnargs).toContain('--no-sandbox');
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "keeps Chromium's shared memory out of /dev/shm, which Kubernetes caps at 64Mi",
    async () => {
      const launch = recordingLaunch();

      await renderPdf(PAGE, settings(), launch);

      expect(launch.browsers[0]?.process()?.spawnargs).toContain('--disable-dev-shm-usage');
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'fails with a clear error past the timeout, and closes the browser',
    async () => {
      const launch = recordingLaunch();
      const slow = async (path: string, timeoutMs: number) => {
        const browser = await launch(path, TIMEOUT_MS);
        await new Promise((done) => setTimeout(done, timeoutMs * 2));
        return browser;
      };

      await expect(renderPdf(PAGE, settings(500), slow)).rejects.toThrow(
        'Rendering the PDF took longer than 500 ms',
      );

      expect(launch.browsers).toHaveLength(1);
      expect(launch.browsers[0]?.connected).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'fails with an error naming the browser path when it cannot start',
    async () => {
      const missing = '/no/such/chromium';

      await expect(
        renderPdf(PAGE, { browserPath: missing, timeoutMs: TIMEOUT_MS }),
      ).rejects.toThrow(missing);
    },
    TEST_TIMEOUT_MS,
  );
});
