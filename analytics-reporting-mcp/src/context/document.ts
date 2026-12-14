import { basename } from 'node:path/posix';
import { parseDocument } from 'yaml';
import { z } from 'zod';

const URI_SCHEME = 'context:///';
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const HEADING = /^#\s+(.+)$/m;
const MAX_DESCRIPTION_LENGTH = 200;

// Only the keys the server reads. A file may have others, such as `utm`.
const frontmatterSchema = z.looseObject({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  sent_at: z.iso.datetime({ offset: true }).optional(),
});

export interface ContextDocument {
  /** The path in the context folder, with `/` separators. */
  path: string;
  uri: string;
  /** The first folder of the path, or undefined for a file that applies to every site. */
  site: string | undefined;
  title: string;
  description: string;
  /** When a dated document, such as a newsletter issue, was sent. */
  sentAt: string | undefined;
  text: string;
}

export class ContextError extends Error {
  override name = 'ContextError';
}

export function contextUri(path: string): string {
  return new URL(URI_SCHEME + path.split('/').map(encodeURIComponent).join('/')).href;
}

export function parseContextDocument(path: string, text: string): ContextDocument {
  const { frontmatter, body } = splitFrontmatter(path, text);
  const segments = path.split('/');
  return {
    path,
    uri: contextUri(path),
    site: segments.length > 1 ? segments[0] : undefined,
    title: frontmatter.title ?? firstHeading(body) ?? basename(path),
    description: frontmatter.description ?? firstParagraph(body),
    sentAt: frontmatter.sent_at,
    text,
  };
}

function splitFrontmatter(
  path: string,
  text: string,
): { frontmatter: z.infer<typeof frontmatterSchema>; body: string } {
  const match = FRONTMATTER.exec(text);
  if (!match) {
    return { frontmatter: {}, body: text };
  }
  const document = parseDocument(match[1] ?? '');
  if (document.errors.length > 0) {
    throw new ContextError(`${path}: the frontmatter is not valid YAML`);
  }
  const result = frontmatterSchema.safeParse(document.toJS() ?? {});
  if (!result.success) {
    throw new ContextError(
      `${path}: the frontmatter is not valid:\n${z.prettifyError(result.error)}`,
    );
  }
  return { frontmatter: result.data, body: text.slice(match[0].length) };
}

function firstHeading(body: string): string | undefined {
  return HEADING.exec(body)?.[1]?.trim();
}

// The first line of prose: not a heading, a table, a rule or a list.
function firstParagraph(body: string): string {
  const line = body
    .split(/\r?\n/)
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate !== '' && !/^(#|\||---|[-*+]\s|>)/.test(candidate));
  if (line === undefined) {
    return '';
  }
  return line.length > MAX_DESCRIPTION_LENGTH
    ? `${line.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
    : line;
}
