import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { ContextError, parseContextDocument, type ContextDocument } from './document.js';

const MARKDOWN_EXTENSION = '.md';
const MS_PER_DAY = 86_400_000;

export interface ContextCatalog {
  documents: readonly ContextDocument[];
  sites: readonly string[];
}

export interface ReportPeriod {
  /** The first day, YYYY-MM-DD, in UTC. */
  from: string;
  /** The last day, YYYY-MM-DD, in UTC. */
  to: string;
}

// Reads every Markdown file of the folder once. A file that cannot be read or
// parsed stops the server, so a bad context file fails before any report.
export function loadContextCatalog(directory: string): ContextCatalog {
  const documents = markdownPaths(directory).map((path) =>
    parseContextDocument(path, readContextFile(directory, path)),
  );
  if (documents.length === 0) {
    throw new ContextError(`The context folder ${directory} holds no Markdown files`);
  }
  const sites = new Set(documents.flatMap((document) => document.site ?? []));
  return { documents, sites: [...sites].sort() };
}

// Each configured site needs a context folder of the same name, so a typo in a
// site key cannot leave a report without its context.
export function checkSitesHaveContext(
  catalog: ContextCatalog,
  sites: readonly string[],
  directory: string,
): void {
  const missing = sites.filter((site) => !catalog.sites.includes(site));
  if (missing.length > 0) {
    throw new ContextError(
      `The context folder ${directory} has no folder for the configured sites: ` +
        `${missing.join(', ')}. Each key of sites in the config file needs a folder of the same name.`,
    );
  }
}

// The documents for one site's report: the ones that apply to every site, the
// site's own, and of the dated ones only those sent in the period or in the
// lookback days before it.
export function selectReportContext(
  catalog: ContextCatalog,
  site: string,
  period: ReportPeriod,
  lookbackDays: number,
): ContextDocument[] {
  const start = Date.parse(period.from) - lookbackDays * MS_PER_DAY;
  const end = Date.parse(period.to) + MS_PER_DAY;
  return catalog.documents.filter((document) => {
    if (document.site !== undefined && document.site !== site) {
      return false;
    }
    if (document.sentAt === undefined) {
      return true;
    }
    const sent = Date.parse(document.sentAt);
    return sent >= start && sent < end;
  });
}

function markdownPaths(directory: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(directory, { recursive: true, encoding: 'utf8' });
  } catch (error) {
    throw new ContextError(`Cannot read the context folder ${directory}: ${errorMessage(error)}`);
  }
  return entries
    .filter((entry) => entry.endsWith(MARKDOWN_EXTENSION))
    .map((entry) => entry.split(sep).join('/'))
    .sort();
}

function readContextFile(directory: string, path: string): string {
  try {
    return readFileSync(join(directory, path), 'utf8');
  } catch (error) {
    throw new ContextError(`Cannot read ${path}: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
