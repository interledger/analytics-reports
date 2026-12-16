// Prints the report page to a tagged PDF with Chromium. Each render launches
// its own browser and closes it, whatever happens, so a failed render leaves
// nothing running. The page runs no JavaScript and loads nothing: every
// request is blocked. Its fonts are data URLs, which Chromium reads without a
// request.

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer, { type Browser } from 'puppeteer-core';
import { errorMessage } from '../errors.js';
import type { RendererSettings } from '../settings.js';

// The image runs as a user that cannot create the namespaces Chromium's
// sandbox needs, so Chromium starts without it. The sandbox guards against
// hostile web pages; this page is our template, with the LLM's text escaped,
// no JavaScript and no network.
// Puppeteer's own defaults add --disable-dev-shm-usage, so Chromium keeps its
// shared memory in /tmp, next to its profile, not in /dev/shm (64Mi in a
// Kubernetes pod). The chart mounts a writable /tmp for both.
const BROWSER_ARGS = ['--no-sandbox'];
// Chromium's crash handler keeps its database under XDG_CONFIG_HOME, or
// $HOME/.config. The image's user has no home (HOME is /) and the root
// filesystem is read-only, so without these the crash handler stops with
// "--database is required" and the browser with it.
const BROWSER_HOME = join(tmpdir(), 'chromium');
// A page object in the PDF; /Type /Pages is the page tree, not a page.
const PAGE_OBJECT = /\/Type\s*\/Page(?![a-zA-Z])/g;

export interface RenderedPdf {
  pdf: Uint8Array;
  pageCount: number;
}

export type BrowserLauncher = (browserPath: string, timeoutMs: number) => Promise<Browser>;

export class PdfRenderError extends Error {
  override name = 'PdfRenderError';
}

export async function launchBrowser(browserPath: string, timeoutMs: number): Promise<Browser> {
  try {
    return await puppeteer.launch({
      executablePath: browserPath,
      headless: true,
      args: BROWSER_ARGS,
      timeout: timeoutMs,
      env: { ...process.env, XDG_CONFIG_HOME: BROWSER_HOME, XDG_CACHE_HOME: BROWSER_HOME },
    });
  } catch (error) {
    throw new PdfRenderError(`Cannot start the browser at ${browserPath}: ${errorMessage(error)}`);
  }
}

export async function renderPdf(
  html: string,
  settings: RendererSettings,
  launch: BrowserLauncher = launchBrowser,
): Promise<RenderedPdf> {
  const launching = launch(settings.browserPath, settings.timeoutMs);
  try {
    const pdf = await withTimeout(
      launching.then((browser) => printPdf(browser, html)),
      settings.timeoutMs,
    );
    return { pdf, pageCount: countPages(pdf) };
  } finally {
    await closeBrowser(launching);
  }
}

async function printPdf(browser: Browser, html: string): Promise<Uint8Array> {
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', (request) => void request.abort());
  await page.setContent(html, { waitUntil: 'load' });
  return page.pdf({
    format: 'A4',
    printBackground: true,
    // Chrome also tags the PDF when it builds the outline; tagged stays
    // explicit because a tagged PDF is what the report needs.
    tagged: true,
    outline: true,
  });
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new PdfRenderError(`Rendering the PDF took longer than ${String(timeoutMs)} ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Waits for a launch still under way, so its browser is closed too. A launch
// that failed has nothing to close.
async function closeBrowser(launching: Promise<Browser>): Promise<void> {
  const browser = await launching.catch(() => undefined);
  await browser?.close();
}

function countPages(pdf: Uint8Array): number {
  return Buffer.from(pdf).toString('latin1').match(PAGE_OBJECT)?.length ?? 0;
}
