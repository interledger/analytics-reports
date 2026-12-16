// The report's stylesheet and logo, read once at start-up. Fonts are inlined
// into the stylesheet as data URLs, so the page renders with no network. A
// missing file stops the server before any report.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../../errors.js';
import type { ReportAssets } from './reportPage.js';

/** The assets folder of the package: /app/assets in the image. */
export const DEFAULT_ASSETS_DIRECTORY = fileURLToPath(new URL('../../../assets/', import.meta.url));

const STYLESHEET = 'report.css';
const LOGO = 'logo.svg';
const URL_REFERENCE = /url\(\s*(["']?)(.*?)\1\s*\)/g;
const LOCAL_FONT = /^fonts\/[\w.-]+\.woff2$/;
const FONT_MEDIA_TYPE = 'font/woff2';

export class ReportAssetsError extends Error {
  override name = 'ReportAssetsError';
}

export function loadReportAssets(directory: string = DEFAULT_ASSETS_DIRECTORY): ReportAssets {
  const stylesheet = readAsset(directory, STYLESHEET).toString('utf8');
  return {
    css: inlineFonts(stylesheet, directory),
    logoSvg: readAsset(directory, LOGO).toString('utf8').trim(),
  };
}

// Replaces each url(fonts/….woff2) with the font as a data URL. Any other
// url() would load from the network, so it is refused.
function inlineFonts(stylesheet: string, directory: string): string {
  return stylesheet.replace(URL_REFERENCE, (_match, _quote, reference: string) => {
    if (!LOCAL_FONT.test(reference)) {
      throw new ReportAssetsError(
        `${STYLESHEET} may only load fonts from fonts/*.woff2, not ${reference}`,
      );
    }
    const base64 = readAsset(directory, reference).toString('base64');
    return `url("data:${FONT_MEDIA_TYPE};base64,${base64}")`;
  });
}

function readAsset(directory: string, path: string): Buffer {
  try {
    return readFileSync(join(directory, path));
  } catch (error) {
    throw new ReportAssetsError(`Cannot read the report asset ${path}: ${errorMessage(error)}`);
  }
}
