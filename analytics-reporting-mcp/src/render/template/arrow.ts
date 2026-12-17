import { html, type SafeHtml } from './html.js';

// A signed change with an arrow for its direction. The arrow is hidden from
// screen readers: the sign says the same.
export function withArrow(value: number, figure: string): SafeHtml {
  if (value > 0) return html`<span aria-hidden="true">▲</span> ${figure}`;
  if (value < 0) return html`<span aria-hidden="true">▼</span> ${figure}`;
  return html`${figure}`;
}
