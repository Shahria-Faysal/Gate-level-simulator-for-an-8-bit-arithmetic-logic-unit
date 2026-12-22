/**
 * Text conversion for the interface: parsing what the user types and
 * formatting numbers for display. These helpers only change how a value is
 * written down. All ALU results come from the engine.
 */

/** "13" -> 13. Whole numbers 0..255 only; anything else is null. */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  return value <= 255 ? value : null;
}

/** "0D", "d", "0x0d" -> 13. One or two hex digits, optional 0x prefix. */
export function parseHex(text: string): number | null {
  const trimmed = text.trim().replace(/^0x/i, '');
  if (!/^[0-9a-f]{1,2}$/i.test(trimmed)) return null;
  return Number.parseInt(trimmed, 16);
}

/** True while a hex entry is merely unfinished (empty, or just the prefix). */
export function isHexIncomplete(text: string): boolean {
  return /^(0x?)?$/i.test(text.trim());
}

export function formatDecimal(value: number): string {
  return String(value);
}

/** Always two uppercase digits: 13 -> "0D". */
export function formatHex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/** "00010010" -> "0001 0010". */
export function groupNibbles(binary: string): string {
  return `${binary.slice(0, 4)} ${binary.slice(4)}`;
}

/** Signed numbers with a real minus sign: -128 -> "\u2212128". */
export function formatSigned(value: number): string {
  return value < 0 ? `\u2212${Math.abs(value)}` : String(value);
}
