// An `html` tagged template that escapes every value placed in it, so text
// from the LLM or the data can never become markup. Fragments built with
// `html`, and assets marked `trusted`, go in as they are.

export class SafeHtml {
  constructor(private readonly markup: string) {}

  toString(): string {
    return this.markup;
  }
}

export type HtmlValue =
  SafeHtml | string | number | null | undefined | false | readonly HtmlValue[];

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const SPECIAL_CHARACTERS = /[&<>"']/g;

export function html(strings: TemplateStringsArray, ...values: HtmlValue[]): SafeHtml {
  const markup = strings.reduce(
    (result, string, index) => result + string + render(values[index]),
    '',
  );
  return new SafeHtml(markup);
}

/** Markup that is ours, such as an asset file: placed without escaping. */
export function trusted(markup: string): SafeHtml {
  return new SafeHtml(markup);
}

function render(value: HtmlValue): string {
  if (value instanceof SafeHtml) return value.toString();
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escape(String(value));
}

function escape(text: string): string {
  return text.replace(SPECIAL_CHARACTERS, (character) => ESCAPES[character] ?? character);
}
