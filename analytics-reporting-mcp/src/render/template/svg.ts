const DECIMALS = 2;

/** An SVG coordinate or length, to 2 decimals: enough for print, short in the markup. */
export function roundCoordinate(value: number): number {
  return Number(value.toFixed(DECIMALS));
}
