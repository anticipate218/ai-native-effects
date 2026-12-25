/**
 * A single-line "balloon" alphabet: each glyph is a few centre-line strokes (SVG path data) in a box
 * 100 units tall, drawn with a fat round brush so it looks like a shaped foil balloon on every platform.
 * Heart and star are filled shapes. Anything else falls back to the system's heaviest sans-serif.
 */

export interface BalloonGlyph {
  /** Width of the centre-line box (the drawn glyph is `STROKE` wider). */
  w: number;
  /** SVG path of the centre lines, or of the outline when `fill` is set. */
  d: string;
  fill?: boolean;
  /** Brush width for this glyph (filled shapes only round their corners with it). */
  stroke?: number;
}

/** Brush width in glyph units (the centre-line box is 100 units tall). */
export const STROKE = 27;

const ROUND = 'M28 0C44 0 56 14 56 50C56 86 44 100 28 100C12 100 0 86 0 50C0 14 12 0 28 0Z';

export const GLYPHS: Readonly<Record<string, BalloonGlyph>> = {
  '0': { w: 56, d: ROUND },
  '1': { w: 30, d: 'M0 25L28 1L28 100' },
  '2': { w: 54, d: 'M2 27C3 10 14 0 28 0C43 0 54 11 54 26C54 40 46 49 35 61L0 100L55 100' },
  '3': { w: 52, d: 'M3 10C9 3 17 0 27 0C41 0 51 9 51 23C51 38 39 46 22 47C41 48 53 58 53 73C53 89 41 100 26 100C15 100 6 96 0 88' },
  '4': { w: 62, d: 'M44 100L44 0L0 70L62 70' },
  '5': { w: 52, d: 'M49 0L8 0L4 46C11 40 19 38 27 38C43 38 53 51 53 68C53 87 41 100 25 100C15 100 6 96 0 89' },
  '6': { w: 54, d: 'M44 1C18 7 0 32 0 66C0 87 12 100 27 100C43 100 54 88 54 70C54 52 43 41 28 41C15 41 4 48 1 60' },
  '7': { w: 54, d: 'M0 0L54 0C39 30 25 62 20 100' },
  '8': {
    w: 54,
    d: 'M27 46C13 46 4 36 4 23C4 10 14 0 27 0C40 0 50 10 50 23C50 36 41 46 27 46C11 46 0 57 0 73C0 89 12 100 27 100C42 100 54 89 54 73C54 57 43 46 27 46Z',
  },
  '9': { w: 54, d: 'M10 99C36 93 54 68 54 34C54 13 42 0 27 0C11 0 0 12 0 30C0 48 11 59 26 59C39 59 50 52 53 40' },
  A: { w: 66, d: 'M0 100L33 0L66 100M13 67L53 67' },
  B: { w: 53, d: 'M0 0L28 0C41 0 49 9 49 23C49 37 40 46 28 46L0 46M28 46C43 46 53 57 53 73C53 89 42 100 28 100L0 100L0 0' },
  C: { w: 58, d: 'M57 18C50 6 41 0 30 0C12 0 0 20 0 50C0 80 12 100 30 100C41 100 50 94 57 82' },
  D: { w: 58, d: 'M0 0L22 0C45 0 58 20 58 50C58 80 45 100 22 100L0 100Z' },
  E: { w: 48, d: 'M48 0L0 0L0 100L48 100M0 49L39 49' },
  F: { w: 46, d: 'M46 0L0 0L0 100M0 49L37 49' },
  G: { w: 60, d: 'M57 18C50 6 41 0 30 0C12 0 0 20 0 50C0 80 12 100 30 100C47 100 60 92 60 74L60 57L36 57' },
  H: { w: 54, d: 'M0 0L0 100M54 0L54 100M0 50L54 50' },
  I: { w: 0, d: 'M0 0L0 100' },
  J: { w: 44, d: 'M44 0L44 72C44 90 34 100 21 100C10 100 3 93 0 83' },
  K: { w: 52, d: 'M0 0L0 100M50 0L1 58M18 39L52 100' },
  L: { w: 44, d: 'M0 0L0 100L44 100' },
  M: { w: 72, d: 'M0 100L4 0L36 62L68 0L72 100' },
  N: { w: 56, d: 'M0 100L0 0L56 100L56 0' },
  O: { w: 64, d: 'M32 0C51 0 64 18 64 50C64 82 51 100 32 100C13 100 0 82 0 50C0 18 13 0 32 0Z' },
  P: { w: 50, d: 'M0 100L0 0L27 0C41 0 50 11 50 27C50 43 40 54 27 54L0 54' },
  Q: { w: 64, d: 'M32 0C51 0 64 18 64 50C64 82 51 100 32 100C13 100 0 82 0 50C0 18 13 0 32 0ZM40 74L64 101' },
  R: { w: 53, d: 'M0 100L0 0L27 0C41 0 50 10 50 26C50 41 40 52 27 52L0 52M27 52L53 100' },
  S: { w: 52, d: 'M49 14C43 5 35 0 26 0C12 0 2 9 2 24C2 40 16 45 28 49C42 54 52 60 52 75C52 91 40 100 26 100C15 100 6 95 0 86' },
  T: { w: 56, d: 'M0 0L56 0M28 0L28 100' },
  U: { w: 56, d: 'M0 0L0 68C0 88 12 100 28 100C44 100 56 88 56 68L56 0' },
  V: { w: 62, d: 'M0 0L31 100L62 0' },
  W: { w: 86, d: 'M0 0L20 100L43 36L66 100L86 0' },
  X: { w: 56, d: 'M0 0L56 100M56 0L0 100' },
  Y: { w: 58, d: 'M0 0L29 50L58 0M29 50L29 100' },
  Z: { w: 52, d: 'M0 0L52 0L0 100L52 100' },
  '!': { w: 0, d: 'M0 0L0 62M0 99.9L0.1 100' },
  '?': { w: 50, d: 'M0 22C2 8 13 0 26 0C40 0 50 10 50 24C50 37 39 43 31 49C26 53 25 57 25 64M25 99.9L25.1 100' },
  '-': { w: 34, d: 'M0 52L34 52' },
  '+': { w: 52, d: 'M26 26L26 78M0 52L52 52' },
  '&': { w: 62, d: 'M62 100L15 39C10 32 8 27 8 21C8 9 17 0 29 0C40 0 48 8 48 19C48 30 40 36 30 42L16 50C6 57 0 65 0 76C0 90 11 100 25 100C43 100 55 85 61 63' },
  '♥': {
    w: 92,
    fill: true,
    stroke: 14,
    d: 'M46 98C18 77 0 58 0 32C0 14 12 2 26 2C35 2 42 8 46 17C50 8 57 2 66 2C80 2 92 14 92 32C92 58 74 77 46 98Z',
  },
  '★': {
    w: 98,
    fill: true,
    stroke: 14,
    d: 'M49 0L61.9 32.3L96.6 34.6L69.9 56.8L78.4 90.5L49 72L19.6 90.5L28.1 56.8L1.4 34.6L36.1 32.3Z',
  },
};

const ALIASES: Readonly<Record<string, string>> = { '♡': '♥', '❤': '♥', '<': '♥', '*': '★', '☆': '★', '✦': '★' };

/** The glyph key for a character: Latin letters are upper-cased, hearts and stars have aliases. */
export function glyphKey(char: string): string {
  const up = char.length === 1 ? char.toUpperCase() : char;
  return ALIASES[up] ?? up;
}

/** Width of a character's centre-line box; unknown characters (CJK, emoji) take a square-ish box. */
export function glyphWidth(key: string): number {
  return GLYPHS[key]?.w ?? 88;
}

/** Splits text into lines of glyph keys. `|` and newlines break lines; spaces are kept as gaps. */
export function parseBalloonText(text: string, maxChars = 16): string[][] {
  const lines: string[][] = [];
  let count = 0;
  for (const raw of text.split(/\||\n/)) {
    const line: string[] = [];
    for (const char of Array.from(raw.replace(/\uFE0F/g, '').trim())) {
      const key = char === ' ' ? ' ' : glyphKey(char);
      if (key !== ' ') {
        if (count >= maxChars) break;
        count++;
      }
      line.push(key);
    }
    if (line.length) lines.push(line);
  }
  return lines;
}
