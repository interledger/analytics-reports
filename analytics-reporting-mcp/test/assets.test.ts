import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadReportAssets } from '../src/render/template/assets.js';
import { writeTempTree } from './helpers.js';

const ASSETS_DIRECTORY = resolve(import.meta.dirname, '../assets');
const LOGO = '<svg viewBox="0 0 1 1"></svg>\n';

describe('loadReportAssets', () => {
  it('loads the real stylesheet with every font inlined, and the logo', () => {
    const assets = loadReportAssets(ASSETS_DIRECTORY);

    expect(assets.css).toContain('@font-face');
    expect(assets.css).toContain('url("data:font/woff2;base64,');
    expect(assets.css).not.toMatch(/url\((?!"data:)/);
    expect(assets.logoSvg).toMatch(/^<svg /);
  });

  // The chart's SVG bars share the class name, and Chrome reads a CSS height
  // as a rect's height: an unscoped .bar rule would flatten the chart.
  it('styles list bars only inside bar lists, never the chart bars', () => {
    const { css } = loadReportAssets(ASSETS_DIRECTORY);
    const selectors = css.match(/(?<=^|[{}])[^{}@]+(?=\{)/g) ?? [];
    const unscopedBar = selectors
      .flatMap((list) => list.split(','))
      .map((selector) => selector.trim())
      .filter((selector) => /^\.bar(?![\w-])/.test(selector));

    expect(unscopedBar).toEqual([]);
  });

  it('inlines a font as base64', () => {
    const directory = writeTempTree({
      'report.css': '@font-face { src: url("fonts/a.woff2") format("woff2"); }',
      'fonts/a.woff2': 'font bytes',
      'logo.svg': LOGO,
    });

    const { css } = loadReportAssets(directory);

    const base64 = Buffer.from('font bytes').toString('base64');
    expect(css).toBe(
      `@font-face { src: url("data:font/woff2;base64,${base64}") format("woff2"); }`,
    );
  });

  it('refuses a stylesheet whose font is missing, naming the file', () => {
    const directory = writeTempTree({
      'report.css': '@font-face { src: url("fonts/missing.woff2"); }',
      'logo.svg': LOGO,
    });

    expect(() => loadReportAssets(directory)).toThrow('fonts/missing.woff2');
  });

  it('refuses a folder with no logo, naming the file', () => {
    const directory = writeTempTree({ 'report.css': 'body {}' });

    expect(() => loadReportAssets(directory)).toThrow('logo.svg');
  });

  it('refuses a stylesheet that loads anything other than a local font', () => {
    const directory = writeTempTree({
      'report.css': '@import url("https://fonts.example.com/x.css");',
      'logo.svg': LOGO,
    });

    expect(() => loadReportAssets(directory)).toThrow('https://fonts.example.com/x.css');
  });
});
