/** IBM PC code page 437, and 8x8 glyphs for all 256 codes on graphics screens. */
import { FONT8X8 } from './font8x8';
import { FONT8X8_EXTRA } from './font8x8-extra';

const LOW = '\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼';
const HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

/** The Unicode character for a CP437 code. */
export function cp437(code: number): string {
  if (code === 0) return ' ';
  if (code < 32) return LOW[code] ?? ' ';
  if (code === 127) return '⌂';
  if (code >= 128) return HIGH[code - 128] ?? ' ';
  return String.fromCharCode(code);
}

/** Look-alikes for characters the font has no glyph for. */
const FALLBACK: Readonly<Record<string, string>> = {
  ƒ: 'f', '₧': 'P', '⌐': '¬', µ: 'u', ε: 'e', ß: 'B', '∩': 'n', '≡': '=', '≥': '>', '≤': '<', '⌠': '|', '⌡': '|', '≈': '~', '∙': '·', '√': 'v', ⁿ: 'n', '∞': '8', '■': '█',
};

const glyphs: Uint8Array[] = Array.from({ length: 256 }, (_, code) => {
  const ascii = (c: number) => FONT8X8.slice(c * 8, c * 8 + 8);
  if (code >= 32 && code < 128) return ascii(code);
  let ch = cp437(code);
  for (let tries = 0; tries < 2; tries++) {
    const cp = ch.codePointAt(0)!;
    if (cp < 128) return ascii(cp);
    const g = FONT8X8_EXTRA.get(cp);
    if (g) return Uint8Array.from(g);
    ch = FALLBACK[ch] ?? ch;
  }
  return ascii(code < 32 ? code : 63); // control pictures as in font8x8, else "?"
});

/** The 8 row bytes (bit 0 = leftmost pixel) for a CP437 code. */
export function glyph8x8(code: number): Uint8Array {
  return glyphs[code & 0xff]!;
}
