import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkSitesHaveContext,
  loadContextCatalog,
  selectReportContext,
} from '../src/context/catalog.js';
import { ContextError, contextUri } from '../src/context/document.js';
import { CONTEXT_FILES, NEWSLETTER, writeTempTree } from './helpers.js';

const REPOSITORY_CONTEXT = resolve(import.meta.dirname, '../../context');

function catalogOf(files: Record<string, string>) {
  return loadContextCatalog(writeTempTree(files));
}

describe('loadContextCatalog', () => {
  it('reads every Markdown file, sorted by path', () => {
    const catalog = catalogOf({ ...CONTEXT_FILES, 'example-org/notes.txt': 'not context' });
    expect(catalog.documents.map((document) => document.path)).toEqual([
      'example-org/guide.md',
      'example-org/newsletter/2026-11.md',
      'other-org/guide.md',
      'umami.md',
    ]);
    expect(catalog.sites).toEqual(['example-org', 'other-org']);
  });

  it('describes a document from its frontmatter and its text', () => {
    const [newsletter] = catalogOf({ 'example-org/2026-11.md': NEWSLETTER }).documents;
    expect(newsletter).toEqual({
      path: 'example-org/2026-11.md',
      uri: 'context:///example-org/2026-11.md',
      site: 'example-org',
      title: 'Newsletter, November 2026',
      description: 'The grant opens.',
      sentAt: '2026-11-19T19:02:38Z',
      text: NEWSLETTER,
    });
  });

  it('takes the title from the first heading, then from the file name', () => {
    const catalog = catalogOf({
      'a.md': 'Text only, no heading.\n',
      'b.md': '---\ndescription: Set by hand.\n---\n# From the heading\n\nText.\n',
    });
    expect(catalog.documents).toMatchObject([
      { path: 'a.md', site: undefined, title: 'a.md', description: 'Text only, no heading.' },
      { path: 'b.md', title: 'From the heading', description: 'Set by hand.' },
    ]);
  });

  it('shortens a long first paragraph for the description', () => {
    const [document] = catalogOf({ 'a.md': `# A\n\n${'x'.repeat(300)}\n` }).documents;
    expect(document?.description).toHaveLength(200);
    expect(document?.description.endsWith('…')).toBe(true);
  });

  it('gives an empty description to a document without prose', () => {
    const [document] = catalogOf({ 'a.md': '# A\n\n| a | b |\n' }).documents;
    expect(document?.description).toBe('');
  });

  it('encodes the path in the resource URI', () => {
    expect(contextUri('example-org/a b.md')).toBe('context:///example-org/a%20b.md');
  });

  it('fails on frontmatter that is not YAML', () => {
    expect(() => catalogOf({ 'a.md': '---\ntitle: [unclosed\n---\n# A\n' })).toThrow(
      new ContextError('a.md: the frontmatter is not valid YAML'),
    );
  });

  it('fails on a sent_at that is not a date and time', () => {
    expect(() => catalogOf({ 'a.md': '---\nsent_at: last week\n---\n# A\n' })).toThrow(
      /a\.md: the frontmatter is not valid:[\s\S]*sent_at/,
    );
  });

  it('fails on a folder without Markdown files', () => {
    expect(() => catalogOf({ 'notes.txt': 'not context' })).toThrow(/holds no Markdown files/);
  });

  it('fails on a folder that does not exist', () => {
    expect(() => loadContextCatalog('/nonexistent/context')).toThrow(
      /Cannot read the context folder \/nonexistent\/context/,
    );
  });

  it('fails on a Markdown path that cannot be read', () => {
    const directory = writeTempTree({ 'a.md': '# A\n' });
    mkdirSync(join(directory, 'folder.md'));
    expect(() => loadContextCatalog(directory)).toThrow(/Cannot read folder\.md/);
  });

  it('reads the context folder of this repository', () => {
    const catalog = loadContextCatalog(REPOSITORY_CONTEXT);
    expect(catalog.sites).toContain('interledger-org');
    expect(catalog.documents.length).toBeGreaterThan(0);
  });
});

describe('checkSitesHaveContext', () => {
  const catalog = catalogOf(CONTEXT_FILES);

  it('passes when every configured site has a context folder', () => {
    expect(() => {
      checkSitesHaveContext(catalog, ['example-org', 'other-org'], '/context');
    }).not.toThrow();
  });

  it('fails and names each configured site without a context folder', () => {
    expect(() => {
      checkSitesHaveContext(catalog, ['example-org', 'exmaple-org', 'third-org'], '/context');
    }).toThrow(
      new ContextError(
        'The context folder /context has no folder for the configured sites: exmaple-org, ' +
          'third-org. Each key of sites in the config file needs a folder of the same name.',
      ),
    );
  });
});

describe('selectReportContext', () => {
  const catalog = catalogOf(CONTEXT_FILES);
  const paths = (from: string, to: string, lookbackDays: number) =>
    selectReportContext(catalog, 'example-org', { from, to }, lookbackDays).map(
      (document) => document.path,
    );

  it('includes a dated document sent in the period', () => {
    expect(paths('2026-11-01', '2026-11-30', 0)).toEqual([
      'example-org/guide.md',
      'example-org/newsletter/2026-11.md',
      'umami.md',
    ]);
  });

  it('includes a dated document sent on the last day of the period', () => {
    expect(paths('2026-11-01', '2026-11-19', 0)).toContain('example-org/newsletter/2026-11.md');
  });

  it('includes a dated document sent in the lookback days before the period', () => {
    expect(paths('2026-12-01', '2026-12-14', 12)).toContain('example-org/newsletter/2026-11.md');
  });

  it('leaves out a dated document sent before the lookback days', () => {
    expect(paths('2026-12-01', '2026-12-14', 11)).toEqual(['example-org/guide.md', 'umami.md']);
  });

  it('leaves out a dated document sent after the period', () => {
    expect(paths('2026-11-01', '2026-11-18', 31)).toEqual(['example-org/guide.md', 'umami.md']);
  });
});
