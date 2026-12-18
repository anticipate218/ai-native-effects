/**
 * Colourwork charts for `<ane-knit>`: a 5 × 7 pixel font, Fair Isle style motif bands and the
 * layout that turns text into a grid of stitches. Pure functions, no DOM.
 *
 * Every glyph and motif here was drawn stitch by stitch for this project.
 */

/** Palette index of a stitch: the main yarn, the contrast yarn (text) and the accent yarn (motifs). */
export const MAIN = 0;
export const CONTRAST = 1;
export const ACCENT = 2;

export type Motif = 'fairisle' | 'snow' | 'stripes' | 'none';
export const MOTIFS: readonly Motif[] = ['fairisle', 'snow', 'stripes', 'none'];

/** Rows of every glyph. */
export const GLYPH_ROWS = 7;
/** Blank columns between letters, and the width of a space. */
const LETTER_GAP = 1;
const SPACE = 2;

const SNOWFLAKE = ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...'];

/** `#` is a stitch in the contrast yarn. Widths vary (I, 1 and punctuation are narrow). */
const FONT: Record<string, readonly string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['....#', '....#', '....#', '....#', '#...#', '#...#', '.###.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  '+': ['...', '...', '.#.', '###', '.#.', '...', '...'],
  ':': ['.', '.', '#', '.', '.', '#', '.'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '♥': ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  '★': ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '##...##'],
  '❄': SNOWFLAKE,
  '*': SNOWFLAKE,
};

/** The glyph for a character (case-insensitive; accents dropped), or `null` if the font lacks it. */
export function glyph(ch: string): readonly string[] | null {
  if (ch === ' ') return null;
  const direct = FONT[ch] ?? FONT[ch.toUpperCase()];
  if (direct) return direct;
  const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return FONT[plain] ?? null;
}

/** Characters the font can knit (others are skipped). */
export const KNITTABLE = Object.keys(FONT).join('');

/** Splits knit text into lines (`|` or a newline) of supported characters and single spaces. */
export function knitLines(text: string): string[] {
  return text
    .split(/\||\n/)
    .map((line) =>
      Array.from(line)
        .filter((ch) => ch === ' ' || glyph(ch))
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => line.length > 0);
}

/** Width in stitches of a line at scale 1. */
export function lineWidth(line: string): number {
  let w = 0;
  let n = 0;
  for (const ch of Array.from(line)) {
    w += ch === ' ' ? SPACE : glyph(ch)![0]!.length;
    n++;
  }
  return n ? w + (n - 1) * LETTER_GAP : 0;
}

/** Greedy word wrap of `lines` to `maxWidth` stitches (at scale 1). Words longer than a line are split. */
export function wrapLines(lines: string[], maxWidth: number): string[] {
  const out: string[] = [];
  for (const line of lines) {
    let current = '';
    for (const word of line.split(' ')) {
      const next = current ? `${current} ${word}` : word;
      if (lineWidth(next) <= maxWidth) {
        current = next;
        continue;
      }
      if (current) out.push(current);
      current = '';
      // A word wider than the line is broken into pieces that fit.
      let piece = '';
      for (const ch of Array.from(word)) {
        if (piece && lineWidth(piece + ch) > maxWidth) {
          out.push(piece);
          piece = '';
        }
        piece += ch;
      }
      current = piece;
    }
    if (current) out.push(current);
  }
  return out;
}

export interface TextBlock {
  lines: string[];
  /** Integer magnification of the 5 × 7 font. */
  scale: number;
  /** Size of the block in stitches and rows. */
  width: number;
  height: number;
}

/** Blank rows between text lines, at scale 1. */
const LINE_GAP = 2;

function blockSize(lines: string[], scale: number): { width: number; height: number } {
  const width = Math.max(0, ...lines.map(lineWidth)) * scale;
  const height = lines.length ? (lines.length * GLYPH_ROWS + (lines.length - 1) * LINE_GAP) * scale : 0;
  return { width, height };
}

/**
 * The largest text block (integer scale up to `maxScale`) that fits `maxCols` × `maxRows`; lines are
 * wrapped at word boundaries when they do not fit. At scale 1 the block may still overflow (it is
 * clipped by the caller).
 */
export function fitText(text: string, maxCols: number, maxRows: number, maxScale = 4): TextBlock {
  const lines = knitLines(text);
  if (!lines.length) return { lines: [], scale: 1, width: 0, height: 0 };
  for (let scale = maxScale; scale >= 1; scale--) {
    const wrapped = wrapLines(lines, Math.floor(maxCols / scale));
    const size = blockSize(wrapped, scale);
    if (size.width <= maxCols && size.height <= maxRows) return { lines: wrapped, scale, ...size };
  }
  const wrapped = wrapLines(lines, Math.max(1, maxCols));
  return { lines: wrapped, scale: 1, ...blockSize(wrapped, 1) };
}

// --- motifs ----------------------------------------------------------------------------

/** A repeating band: rows of `period`-wide repeats; `.` is the main yarn, `a` accent, `c` contrast. */
interface Band {
  rows: readonly string[];
}

const LICE: Band = { rows: ['c...'] };
const ZIGZAG: Band = { rows: ['a...', '.a.a', '..a.'] };
const ZIGZAG_UP: Band = { rows: ['..a.', '.a.a', 'a...'] };
// Crosses and lozenges with a contrast heart: the classic "OXO" band.
const OXO: Band = {
  rows: [
    'aa...aa....a....',
    '.aa.aa....aaa...',
    '..aaa....aa.aa..',
    '...c....aa.c.aa.',
    '..aaa....aa.aa..',
    '.aa.aa....aaa...',
    'aa...aa....a....',
  ],
};
// Pines and snowflakes, for taller panels.
const PINES: Band = {
  rows: [
    '...a......c....',
    '..aaa...c.c.c..',
    '.aaaaa...ccc...',
    '...a....ccccc..',
    '..aaa....ccc...',
    '.aaaaa..c.c.c..',
    'aaaaaaa...c....',
    '...a...........',
    '...a...........',
  ],
};
// Small diamonds with a contrast centre ("peerie" band).
const PEERIE: Band = { rows: ['..a...', '.a.a..', 'a.c.a.', '.a.a..', '..a...'] };
const GAP: Band = { rows: ['.'] };

/** Fair Isle yokes, tallest first; the layout picks the tallest that leaves room for the text. */
const YOKES: readonly (readonly Band[])[] = [
  [LICE, GAP, ZIGZAG, GAP, PINES, GAP, ZIGZAG_UP, GAP, LICE],
  [LICE, GAP, ZIGZAG, GAP, OXO, GAP, ZIGZAG_UP, GAP, LICE],
  [ZIGZAG, GAP, OXO, GAP, ZIGZAG_UP],
  [LICE, GAP, OXO, GAP, LICE],
  [ZIGZAG, GAP, PEERIE],
  [LICE, GAP, ZIGZAG],
  [LICE],
];

function bandHeight(bands: readonly Band[]): number {
  return bands.reduce((n, b) => n + b.rows.length, 0);
}

const CODE: Record<string, number> = { '.': MAIN, a: ACCENT, c: CONTRAST };

export interface KnitPattern {
  cols: number;
  rows: number;
  /** Palette index per stitch, row-major from the top row. */
  cells: Uint8Array;
  /** Where the text landed (stitches), or `null` without text. */
  text: { col: number; row: number; width: number; height: number; scale: number; lines: string[] } | null;
  /** Rows taken by each Fair Isle yoke (top and, mirrored, bottom), `0` without yokes. */
  yoke: number;
}

/** Plain stitches kept on each side of the text (some are hidden by the panel edge). */
export function marginCols(cols: number): number {
  return Math.max(2, Math.round(cols * 0.06));
}

/** Fewest columns a chart needs so that a word `width` stitches wide fits between the margins. */
export function colsFor(width: number): number {
  let cols = width + 4;
  while (cols - 2 * marginCols(cols) < width) cols++;
  return cols;
}

export interface PatternOptions {
  cols: number;
  rows: number;
  text: string;
  motif: Motif;
  seed: number;
}

/** Deterministic integer hash → [0, 1). */
function hash(a: number, b: number, seed: number): number {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Lays out a colourwork chart for a panel of `cols` × `rows` stitches: the text in the contrast yarn,
 * centred, as large as fits; Fair Isle yokes above and below it (`fairisle`), scattered snowflakes
 * (`snow`) or stripes (`stripes`) around it; a clear margin keeps the letters readable.
 */
export function knitPattern({ cols, rows, text, motif, seed }: PatternOptions): KnitPattern {
  cols = Math.max(1, Math.floor(cols));
  rows = Math.max(1, Math.floor(rows));
  const cells = new Uint8Array(cols * rows);
  const set = (i: number, j: number, v: number): void => {
    if (i >= 0 && j >= 0 && i < cols && j < rows) cells[j * cols + i] = v;
  };
  const textCols = Math.max(1, cols - marginCols(cols) * 2);

  // The tallest yoke that still leaves the text (at scale 1) and some air around it.
  const lines = knitLines(text);
  const minText = lines.length ? blockSize(wrapLines(lines, textCols), 1).height : 0;
  let yoke: readonly Band[] = [];
  if (motif === 'fairisle') {
    for (const candidate of YOKES) {
      const h = bandHeight(candidate);
      if (rows - 2 * (h + 2) - 4 >= minText) {
        yoke = candidate;
        break;
      }
    }
  }
  const yokeRows = yoke.length ? bandHeight(yoke) + 1 : 0; // one row of margin at the panel edge
  const freeTop = yokeRows;
  const freeRows = rows - 2 * yokeRows;

  // Text: as large as fits between the yokes, leaving two rows of air above and below.
  const block = fitText(text, textCols, Math.max(1, freeRows - 4));
  let placed: KnitPattern['text'] = null;
  if (block.lines.length) {
    const top = freeTop + Math.max(0, Math.floor((freeRows - block.height) / 2));
    const left = Math.floor((cols - block.width) / 2);
    let y = top;
    for (const line of block.lines) {
      let x = left + Math.floor((block.width - lineWidth(line) * block.scale) / 2);
      for (const ch of Array.from(line)) {
        if (ch === ' ') {
          x += (SPACE + LETTER_GAP) * block.scale;
          continue;
        }
        const g = glyph(ch)!;
        g.forEach((row, gy) => {
          Array.from(row).forEach((px, gx) => {
            if (px !== '#') return;
            for (let sy = 0; sy < block.scale; sy++) {
              for (let sx = 0; sx < block.scale; sx++) set(x + gx * block.scale + sx, y + gy * block.scale + sy, CONTRAST);
            }
          });
        });
        x += (g[0]!.length + LETTER_GAP) * block.scale;
      }
      y += (GLYPH_ROWS + LINE_GAP) * block.scale;
    }
    placed = { col: left, row: top, width: block.width, height: block.height, scale: block.scale, lines: block.lines };
  }

  // Keep-out zone around the text: motifs never crowd the letters.
  const pad = 2;
  const clear = (i: number, j: number): boolean =>
    !placed || i < placed.col - pad || i >= placed.col + placed.width + pad || j < placed.row - pad || j >= placed.row + placed.height + pad;

  if (yoke.length) {
    // Repeats are centred on the middle stitch so the yoke is symmetric.
    let y = 1;
    for (const band of yoke) {
      band.rows.forEach((row, k) => {
        const period = row.length;
        const offset = Math.floor(cols / 2) - Math.floor(period / 2);
        for (let i = 0; i < cols; i++) {
          const code = CODE[row[(((i - offset) % period) + period) % period]!] ?? MAIN;
          if (code === MAIN) continue;
          set(i, y + k, code);
          set(i, rows - 1 - (y + k), code); // mirrored at the hem
        }
      });
      y += band.rows.length;
    }
    // Sparse "lice" dots in the field between the yokes, mirrored like the yokes.
    const centre = Math.floor(cols / 2);
    for (let k = 0; ; k++) {
      const j = freeTop + 2 + 4 * k;
      if (j > (rows - 1) / 2) break;
      const shift = k % 2 ? 2 : 0;
      for (let i = 0; i < cols; i++) {
        if ((((i - centre + shift) % 4) + 4) % 4 !== 0) continue;
        if (clear(i, j)) set(i, j, CONTRAST);
        if (clear(i, rows - 1 - j)) set(i, rows - 1 - j, CONTRAST);
      }
    }
  } else if (motif === 'snow') {
    // Snowflakes scattered by seed (no overlaps, none on the text), plus a few single dots.
    const size = SNOWFLAKE.length;
    const taken: Array<[number, number]> = [];
    const attempts = Math.ceil((cols * rows) / 18);
    for (let n = 0; n < attempts; n++) {
      const x = Math.floor(hash(n, 1, seed) * (cols - size + 3)) - 1;
      const y = Math.floor(hash(n, 2, seed) * (rows - size + 3)) - 1;
      if (taken.some(([tx, ty]) => Math.abs(tx - x) < size + 3 && Math.abs(ty - y) < size + 2)) continue;
      let ok = true;
      for (let gy = -1; gy <= size && ok; gy++) for (let gx = -1; gx <= size && ok; gx++) ok = clear(x + gx, y + gy);
      if (!ok) continue;
      taken.push([x, y]);
      const colour = hash(n, 3, seed) < 0.5 ? CONTRAST : ACCENT;
      SNOWFLAKE.forEach((row, gy) => Array.from(row).forEach((px, gx) => px === '#' && set(x + gx, y + gy, colour)));
    }
    for (let n = 0; n < attempts * 2; n++) {
      const x = Math.floor(hash(n, 5, seed) * cols);
      const y = Math.floor(hash(n, 6, seed) * rows);
      if (!clear(x, y)) continue;
      if (taken.some(([tx, ty]) => x >= tx - 1 && x <= tx + size && y >= ty - 1 && y <= ty + size)) continue;
      set(x, y, CONTRAST);
    }
  } else if (motif === 'stripes') {
    // Two-row stripes (accent, then contrast) every eight rows, interrupted around the text.
    for (let j = 0; j < rows; j++) {
      const phase = j % 8;
      const code = phase < 2 ? ACCENT : phase === 4 ? CONTRAST : MAIN;
      if (code === MAIN) continue;
      for (let i = 0; i < cols; i++) if (clear(i, j)) set(i, j, code);
    }
  }

  return { cols, rows, cells, text: placed, yoke: yokeRows };
}

// --- knitting order ----------------------------------------------------------------------

/**
 * Knitting order of the stitch in column `i`, row `j` (rows counted from the top): the fabric grows
 * from the bottom row up and the carriage runs back and forth, so even rows (from the bottom) go left
 * to right and odd rows right to left.
 */
export function stitchOrder(i: number, j: number, cols: number, rows: number): number {
  const course = rows - 1 - j;
  return course * cols + (course % 2 === 0 ? i : cols - 1 - i);
}

/**
 * Knitting order of the first stitch that differs between two charts of the same size, or the
 * number of stitches when they are identical: everything knitted after that point must be undone.
 */
export function firstChange(a: Uint8Array, b: Uint8Array, cols: number, rows: number): number {
  let first = cols * rows;
  for (let j = rows - 1; j >= 0; j--) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      if (a[k] !== b[k]) first = Math.min(first, stitchOrder(i, j, cols, rows));
    }
    if (first < cols * rows) return first;
  }
  return first;
}
