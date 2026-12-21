import { defineElement, EffectElement } from '../../core/effect-element';
import { clamp, createRandom, damp, parseNumber, springStep } from '../../core/math';
import { bookPose, fallStep, faceShade, leanAngle, poseTransform, project, restPose, rowLayout, solveHeight, type BookPose, type Camera, type PoseOptions } from './shelf-math';
import { clothTexture, woodTexture } from './textures';

export type BookStyle = 'cloth' | 'leather' | 'jacket' | 'paper';
export type ShelfState = 'closed' | 'opening' | 'open' | 'closing';

const STYLES: readonly BookStyle[] = ['cloth', 'cloth', 'jacket', 'paper', 'leather', 'cloth', 'jacket', 'paper'];
/** Default cloth colours: deep, bookish, and a couple of light ones. */
const CLOTH = ['#7a2430', '#1f4a3c', '#23335c', '#b4873a', '#2c5c61', '#57294a', '#e6d9bb', '#2f2b27', '#9a4628', '#7d8d68', '#c8b088', '#3a5878'];
const MOTIFS = ['sun', 'moon', 'waves', 'peaks', 'rings', 'star'] as const;
const DEPTH_RATIO = 0.66;
const GAP = 1.5;
const BOOKEND_T = 8;
/** Camera: perspective distance (px) and eye height (fraction of the element height, above the shelf). */
const PERSPECTIVE = 1700;
const EYE = 0.12;
/** How far the front cover swings open (degrees): a little short of flat, so the spread reads as a book. */
const OPEN_ANGLE = 160;

/** Relative luminance of a #rgb / #rrggbb colour (other formats count as mid-grey). */
export function luminance(color: string): number {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 0.2;
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

export interface BookSpec {
  title: string;
  author: string;
  color: string;
  ink: string;
  style: BookStyle;
  /** Spine thickness in px (`null`: from the seed and book height). */
  thickness: number | null;
  /** Height relative to `book-height`, 0.6–1. */
  height: number;
  cover: string | null;
  motif: (typeof MOTIFS)[number];
}

/** Reads one book's look from its element's data attributes, filling gaps from a seeded random. */
export function readBook(el: Element, index: number, seed: number): BookSpec {
  const rnd = createRandom(seed * 7919 + index * 104729 + 13);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length) % list.length]!;
  const d = (el as HTMLElement).dataset ?? {};
  const heading = el.querySelector('h1, h2, h3, h4, h5, h6, [data-book-title]')?.textContent?.trim();
  const color = d.color?.trim() || pick(CLOTH);
  const style = (['cloth', 'leather', 'jacket', 'paper'] as const).find((s) => s === d.style) ?? pick(STYLES);
  const light = luminance(color) > 0.33;
  const fallbackInk = style === 'paper' || light ? '#2a211a' : style === 'jacket' ? '#fbf5e9' : 'var(--_foil)';
  const height = parseNumber(d.height, 0.84 + rnd() * 0.16, 0.6, 1);
  const width = d.width ? parseNumber(d.width, 0, 8, 120) : null;
  const motif = (MOTIFS as readonly string[]).includes(d.motif ?? '') ? (d.motif as BookSpec['motif']) : pick(MOTIFS);
  return {
    title: d.title?.trim() || heading || `Volume ${index + 1}`,
    author: d.author?.trim() ?? '',
    color,
    ink: d.ink?.trim() || fallbackInk,
    style,
    thickness: width || null,
    height,
    cover: d.cover?.trim() || null,
    motif,
  };
}

/** What a spine prints for an author: the surname. */
export const surname = (author: string): string => author.trim().split(/\s+/).pop() ?? '';

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const STYLE = /* css */ `
:host {
  --_wall: var(--ane-shelf-wall, #1c2a24);
  --_wood: var(--ane-shelf-wood, #6e4529);
  --_foil: var(--ane-shelf-foil, #e2bf6e);
  --_paper: var(--ane-shelf-paper, #f5eedd);
  --_text: var(--ane-shelf-text, #2b2219);
  --_focus: var(--ane-shelf-focus, #ffd98a);
  --_serif: var(--ane-shelf-serif, 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif);
  --_sans: var(--ane-shelf-sans, ui-sans-serif, system-ui, 'Segoe UI', Roboto, sans-serif);
  display: block;
  position: relative;
  width: 100%;
  height: var(--ane-size, 440px);
  overflow: hidden;
  contain: layout paint;
  background:
    radial-gradient(70% 55% at 50% 8%, color-mix(in srgb, #ffcf8a 26%, transparent), transparent 70%),
    radial-gradient(120% 80% at 50% 110%, color-mix(in srgb, #000 55%, transparent), transparent 60%),
    var(--_wall);
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
:host([hidden]) { display: none; }
.scene { position: absolute; inset: 0; perspective: var(--_persp, 1700px); perspective-origin: 50% var(--_eye, 12%); }
.world { position: absolute; left: 50%; top: var(--_floor, 80%); width: 0; height: 0; transform-style: preserve-3d; }
.world, .row, .book, .body, .board { transform-style: preserve-3d; }
.row, .book, .body, .board { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.face {
  position: absolute; box-sizing: border-box; margin: 0;
  backface-visibility: hidden; -webkit-backface-visibility: hidden;
  transform-origin: 0 0;
}
.face::after { content: ''; position: absolute; inset: 0; background: #000; opacity: var(--shade, 0); pointer-events: none; border-radius: inherit; }

/* Shelf */
.plank-top, .plank-front, .cavity, .drop { position: absolute; pointer-events: none; }
.plank-top {
  left: calc(var(--_len) * -0.5); top: 0; width: var(--_len); height: calc(var(--_depth) + var(--_lip));
  transform-origin: 0 0; transform: translateZ(calc(var(--_depth) * -1)) rotateX(90deg);
  background:
    linear-gradient(180deg, rgb(0 0 0 / .55), rgb(0 0 0 / .32) 55%, rgb(0 0 0 / .05) 88%, rgb(255 255 255 / .08)),
    var(--_woodtex) 0 0 / 512px 96px, var(--_wood);
  background-blend-mode: normal, overlay, normal;
}
.plank-front {
  left: calc(var(--_len) * -0.5); top: 0; width: var(--_len); height: var(--_plank);
  transform: translateZ(var(--_lip));
  background:
    linear-gradient(180deg, rgb(255 255 255 / .22), rgb(255 255 255 / .04) 14%, rgb(0 0 0 / .08) 60%, rgb(0 0 0 / .4)),
    var(--_woodtex) 0 37px / 512px 96px, color-mix(in srgb, var(--_wood) 88%, #000);
  background-blend-mode: normal, overlay, normal;
}
.plank-front::after {
  content: ''; position: absolute; left: 0; right: 0; top: 100%; height: 70px;
  background: linear-gradient(180deg, rgb(0 0 0 / .55), rgb(0 0 0 / .18) 40%, transparent);
}
.cavity {
  left: calc(var(--_len) * -0.5); width: var(--_len); top: calc(var(--_cave) * -1); height: var(--_cave);
  transform: translateZ(calc(var(--_depth) * -1));
  background: linear-gradient(0deg, rgb(0 0 0 / .62), rgb(0 0 0 / .38) 45%, rgb(0 0 0 / 0));
  -webkit-mask: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
  mask: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
}
.drop {
  left: 0; top: 0; width: 10px; height: 10px; opacity: 0;
  background: radial-gradient(closest-side, rgb(0 0 0 / .55), rgb(0 0 0 / .25) 55%, transparent);
}

/* Bookends: dark cast-iron plates with a worn edge. */
.end .face { background: linear-gradient(180deg, #4a4640, #2b2926 55%, #1c1b19); }
.end .e-top { background: linear-gradient(90deg, #8a8172, #514b43); }
.end .e-side {
  background: radial-gradient(120% 90% at 30% 10%, rgb(255 255 255 / .1), transparent 60%), linear-gradient(180deg, #3a3733, #1d1c1a);
  border-radius: 0 6px 0 0;
}

/*
 * Books. Every book is built at the size it has when open (--g = open size / shelf size) and shrunk
 * onto the shelf, so the open page is drawn 1:1 and its text stays sharp (Chrome rasterises 3D
 * layers at their own CSS scale: magnifying a small book would blur it). Small details scale with --g.
 */
.book { --c: #7a2430; --ink: var(--_foil); }
.spine {
  left: calc(var(--t) * -0.5); top: calc(var(--h) * -1); width: var(--t); height: var(--h);
  appearance: none; -webkit-appearance: none; border: 0; padding: 0; font: inherit; color: var(--ink); cursor: pointer;
  display: flex; flex-direction: column; align-items: center; overflow: hidden; outline: none;
  border-radius: calc(2px * var(--g)) calc(2px * var(--g)) calc(1.5px * var(--g)) calc(1.5px * var(--g));
  background-image:
    linear-gradient(90deg, rgb(0 0 0 / .42), rgb(0 0 0 / .1) 12%, rgb(255 255 255 / .12) 30%, rgb(255 255 255 / .05) 48%, rgb(0 0 0 / .1) 74%, rgb(0 0 0 / .46)),
    var(--_clothtex);
  background-size: 100% 100%, calc(96px * var(--g)) calc(96px * var(--g));
  background-color: var(--c);
  background-blend-mode: normal, overlay;
}
.spine:focus-visible { outline: calc(2.5px * var(--g)) solid var(--_focus); outline-offset: calc(3px * var(--g)); }
.sp-title {
  flex: 1 1 0; min-height: 0; max-width: 100%;
  writing-mode: vertical-rl; text-orientation: sideways; box-sizing: border-box;
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font: 600 var(--fs) / 1 var(--_serif); letter-spacing: .07em; text-transform: uppercase;
  padding: calc(10px * var(--g)) 0 calc(8px * var(--g)); text-align: center;
}
.sp-author {
  flex: none; max-height: 34%; box-sizing: border-box; writing-mode: vertical-rl; text-orientation: sideways; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font: 500 calc(var(--fs) * .62) / 1 var(--_sans); letter-spacing: .08em; text-transform: uppercase; opacity: .86;
  padding: calc(2px * var(--g)) 0 calc(8px * var(--g));
}
.sp-rule { flex: none; width: 100%; height: 0; border-top: calc(1px * var(--g)) solid currentColor; opacity: .75; }
.sp-rule.top { margin-top: calc(9px * var(--g)); box-shadow: 0 calc(3px * var(--g)) 0 calc(-2px * var(--g)) currentColor; height: calc(3px * var(--g)); }
.sp-rule.bottom { margin-bottom: calc(9px * var(--g)); box-shadow: 0 calc(-3px * var(--g)) 0 calc(-2px * var(--g)) currentColor; height: calc(3px * var(--g)); border-top: 0; border-bottom: calc(1px * var(--g)) solid currentColor; }
.sp-mark { flex: none; width: max(calc(6px * var(--g)), calc(var(--t) * .3)); aspect-ratio: 1; border-radius: 50%; border: calc(1px * var(--g)) solid currentColor; margin: calc(2px * var(--g)) 0 calc(9px * var(--g)); opacity: .85; }
/* Foil: a metallic ramp across the glyphs (vertical text runs top to bottom, so the ramp runs across it). */
.foil .sp-title, .foil .sp-author, .foil .cv-title, .foil .cv-author {
  background: linear-gradient(90deg, #fff1bf, var(--ink) 36%, color-mix(in srgb, var(--ink) 66%, #4f3208) 68%, #f7e2a1);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
.foil .cv-title, .foil .cv-author { background-image: linear-gradient(180deg, #fff1bf, var(--ink) 36%, color-mix(in srgb, var(--ink) 66%, #4f3208) 68%, #f7e2a1); }
.s-leather .spine {
  background-image:
    linear-gradient(90deg, rgb(0 0 0 / .5), rgb(0 0 0 / .1) 14%, rgb(255 255 255 / .16) 32%, rgb(255 255 255 / .04) 50%, rgb(0 0 0 / .14) 74%, rgb(0 0 0 / .55)),
    linear-gradient(180deg, transparent 17%, rgb(0 0 0 / .4) 17.5%, rgb(255 255 255 / .28) 18.6%, rgb(0 0 0 / .25) 20%, transparent 20.5%,
      transparent 77%, rgb(0 0 0 / .4) 77.5%, rgb(255 255 255 / .28) 78.6%, rgb(0 0 0 / .25) 80%, transparent 80.5%),
    var(--_clothtex);
  background-size: 100% 100%, 100% 100%, calc(64px * var(--g)) calc(64px * var(--g));
  background-blend-mode: normal, normal, soft-light;
}
/* Leather: raised bands instead of foil rules; the title sits in the panel between them, the name below. */
.s-leather .sp-rule, .s-leather .sp-mark { display: none; }
.s-leather .sp-title { flex: none; height: calc(var(--h) * .52); margin-top: calc(var(--h) * .225); padding: calc(4px * var(--g)) 0; }
.s-leather .sp-author { margin-top: calc(var(--h) * .065); max-height: calc(var(--h) * .17); padding: 0; }
.s-jacket .spine {
  background-image:
    linear-gradient(90deg, rgb(0 0 0 / .3), rgb(255 255 255 / .1) 26%, rgb(255 255 255 / .02) 52%, rgb(0 0 0 / .32)),
    linear-gradient(180deg, transparent 72%, var(--c2) 72%);
  background-size: 100% 100%, 100% 100%;
  background-blend-mode: normal, normal;
}
/* Jacket: title and name on the colour block (top 72%), the publisher's mark on the band below it. */
.s-jacket .sp-rule { display: none; }
.s-jacket .sp-title { font: 800 calc(var(--fs) * 1.02) / 1 var(--_sans); letter-spacing: .03em; padding: calc(var(--h) * .06) 0 calc(6px * var(--g)); }
.s-jacket .spine { padding-bottom: calc(var(--h) * .31); }
.s-jacket .sp-author { font-weight: 650; padding: 0 0 calc(4px * var(--g)); }
.s-jacket .sp-mark { position: absolute; left: 50%; bottom: calc(var(--h) * .1); translate: -50% 0; margin: 0; border: 0; background: var(--ink2); border-radius: calc(2px * var(--g)); }
.s-paper .spine {
  background-image:
    linear-gradient(90deg, rgb(0 0 0 / .22), rgb(255 255 255 / .16) 26%, rgb(255 255 255 / .04) 52%, rgb(0 0 0 / .24)),
    linear-gradient(180deg, transparent 7%, var(--c2) 7% 11%, transparent 11%);
  background-size: 100% 100%, 100% 100%;
  background-blend-mode: normal, normal;
}
.s-paper .sp-title { font-weight: 500; text-transform: none; letter-spacing: .02em; padding-top: calc(var(--h) * .13); }
.s-paper .sp-mark { border-radius: calc(1px * var(--g)); width: max(calc(5px * var(--g)), calc(var(--t) * .22)); background: currentColor; }

/* Page edges: one hairline per leaf, scaled with the book. */
.top, .fore { --e: calc(1.5px * var(--g)); --l1: calc(1px * var(--g)); --l2: calc(1.6px * var(--g)); --l3: calc(2.4px * var(--g)); }
.top {
  left: calc(var(--t) * -0.5); top: calc(var(--h) * -1); width: var(--t); height: var(--w);
  transform: translateZ(calc(var(--w) * -1)) rotateX(90deg);
  background:
    linear-gradient(90deg, var(--c) 0 var(--e), transparent var(--e) calc(100% - var(--e)), var(--c) calc(100% - var(--e))),
    linear-gradient(180deg, transparent calc(100% - 2 * var(--e)), var(--c) calc(100% - 2 * var(--e))),
    repeating-linear-gradient(90deg, #f3ead6 0 var(--l1), #d8ccb2 var(--l1) var(--l2), #ece2cb var(--l2) var(--l3)), #eee4cd;
}
.back {
  left: calc(var(--t) * -0.5); top: calc(var(--h) * -1); width: var(--w); height: var(--h);
  transform: translateZ(calc(var(--w) * -1)) rotateY(-90deg);
  background: var(--_clothtex) 0 0 / calc(96px * var(--g)) calc(96px * var(--g)), var(--c); background-blend-mode: overlay;
}
.fore {
  left: calc(var(--t) * -0.5); top: calc(var(--h) * -1); width: var(--t); height: var(--h);
  transform-origin: 50% 50%;
  transform: translateZ(calc(var(--w) * -1)) rotateY(180deg);
  background:
    linear-gradient(90deg, var(--c) 0 var(--e), transparent var(--e) calc(100% - var(--e)), var(--c) calc(100% - var(--e))),
    repeating-linear-gradient(90deg, #f3ead6 0 var(--l1), #d8ccb2 var(--l1) var(--l2), #ece2cb var(--l2) var(--l3)), #eee4cd;
}
.board {
  left: calc(var(--t) * 0.5); top: calc(var(--h) * -1);
  transform-origin: 0 0;
  transform: rotateY(90deg) rotateY(calc(var(--open, 0) * -1deg));
}
.cv-out, .cv-in { left: 0; top: 0; width: var(--w); height: var(--h); border-radius: 1px 3px 3px 1px; overflow: hidden; }
/* Endpaper: a printed trellis in tints of the cloth, with an optional bookplate. */
.cv-in { transform-origin: 50% 50%; transform: translateZ(-0.6px) rotateY(180deg); border-radius: 3px 1px 1px 3px;
  --e-base: color-mix(in srgb, var(--c) 56%, #efe4cc);
  --e-line: color-mix(in srgb, color-mix(in srgb, var(--c) 70%, #1a120a) 45%, transparent);
  --e-dot: color-mix(in srgb, var(--c) 25%, #fff6df);
  background:
    radial-gradient(circle, var(--e-dot) 0 1.4px, transparent 1.9px) 0 0 / 16px 16px,
    radial-gradient(circle, var(--e-dot) 0 1.4px, transparent 1.9px) 8px 8px / 16px 16px,
    repeating-linear-gradient(45deg, transparent 0 10.3px, var(--e-line) 10.3px 11.31px),
    repeating-linear-gradient(-45deg, transparent 0 10.3px, var(--e-line) 10.3px 11.31px),
    var(--e-base);
}
.plate {
  position: absolute; left: 50%; top: 44%; translate: -50% -50%; width: 54%; box-sizing: border-box; padding: 12px 10px 13px;
  background: linear-gradient(160deg, #fbf4e2, #efe4cb); color: #3b2a1c; text-align: center; border-radius: 2px;
  box-shadow: 0 1px 2px rgb(0 0 0 / .28), inset 0 0 0 1px rgb(59 42 28 / .45), inset 0 0 0 4px #f6eedb, inset 0 0 0 5px rgb(59 42 28 / .3);
}
.plate::before {
  content: ''; display: block; width: 26px; height: 16px; margin: 0 auto 8px; background: currentColor; opacity: .72;
  clip-path: polygon(0 12%, 50% 26%, 100% 12%, 100% 86%, 50% 100%, 0 86%, 0 12%, 6% 20%, 6% 80%, 47% 92%, 47% 33%, 6% 20%);
}
.pl-ex { display: block; font: 650 8px/1 var(--_sans); letter-spacing: .34em; text-transform: uppercase; opacity: .7; }
.pl-name { display: block; margin-top: 6px; font: italic 500 15px/1.15 var(--_serif); overflow-wrap: anywhere; }
.cv-in::before {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(270deg, rgb(0 0 0 / .32), rgb(0 0 0 / 0) 16%);
}
.cv-out {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center;
  padding: 14% 12%; color: var(--ink);
  background: linear-gradient(90deg, rgb(0 0 0 / .32), rgb(255 255 255 / .06) 5%, rgb(255 255 255 / 0) 9%, rgb(0 0 0 / .05) 100%),
    var(--_clothtex) 0 0 / 96px 96px, var(--c);
  background-blend-mode: normal, overlay, normal;
}
.cv-out::before { content: ''; position: absolute; inset: 7%; border: 1px solid currentColor; outline: 1px solid currentColor; outline-offset: 3px; opacity: .55; pointer-events: none; }
.cv-title { font: 600 calc(var(--w) * .095) / 1.08 var(--_serif); letter-spacing: .05em; text-transform: uppercase; overflow-wrap: anywhere; }
.cv-author { font: 500 calc(var(--w) * .052) / 1.2 var(--_sans); letter-spacing: .14em; text-transform: uppercase; opacity: .9; }
.cv-art { width: 46%; aspect-ratio: 1; flex: none; color: inherit; opacity: .92; }
.s-jacket .cv-out { justify-content: flex-end; align-items: flex-start; text-align: left; padding: 10% 11%;
  background: linear-gradient(90deg, rgb(0 0 0 / .3), rgb(255 255 255 / .05) 5%, transparent 9%), var(--c); }
.s-jacket .cv-out::before { display: none; }
.s-jacket .cv-art { position: absolute; left: 10%; top: 8%; width: 80%; color: var(--c2); opacity: 1; }
.s-jacket .cv-title { font: 800 calc(var(--w) * .11) / 1 var(--_sans); letter-spacing: -.01em; text-transform: none; }
.s-paper .cv-out { justify-content: space-between; padding: 16% 11% 10%;
  background: linear-gradient(90deg, rgb(0 0 0 / .18), transparent 7%), linear-gradient(180deg, transparent 5%, var(--c2) 5% 9%, transparent 9%), var(--c); }
.s-paper .cv-out::before { display: none; }
.s-paper .cv-title { font: 500 calc(var(--w) * .1) / 1.1 var(--_serif); text-transform: none; letter-spacing: 0; }
.s-paper .cv-art { color: var(--c2); }
.cover-img { position: absolute; inset: 0; background-size: cover; background-position: center; }
.has-img .cv-out > :not(.cover-img) { display: none; }
.has-img .cv-out::before { display: none; }

/* Motifs, drawn with currentColor. */
.m-sun { background: radial-gradient(circle, currentColor 0 26%, transparent 27%), repeating-conic-gradient(currentColor 0 4deg, transparent 4deg 22.5deg); -webkit-mask: radial-gradient(circle, #000 0 66%, transparent 67%); mask: radial-gradient(circle, #000 0 66%, transparent 67%); }
.m-moon { background: radial-gradient(circle at 62% 42%, transparent 0 34%, currentColor 35% 49%, transparent 50%); }
.m-waves { background: repeating-radial-gradient(circle at 50% 120%, currentColor 0 3px, transparent 3px 9px); -webkit-mask: radial-gradient(circle, #000 0 64%, transparent 65%); mask: radial-gradient(circle, #000 0 64%, transparent 65%); }
.m-peaks { background: conic-gradient(from 150deg at 38% 30%, currentColor 0 60deg, transparent 60deg), conic-gradient(from 150deg at 70% 48%, currentColor 0 60deg, transparent 60deg); opacity: .85; -webkit-mask: linear-gradient(#000 0 82%, transparent 82%); mask: linear-gradient(#000 0 82%, transparent 82%); }
.m-rings { background: repeating-radial-gradient(circle, currentColor 0 1.5px, transparent 1.5px 7px); -webkit-mask: radial-gradient(circle, #000 0 66%, transparent 67%); mask: radial-gradient(circle, #000 0 66%, transparent 67%); }
.m-star { background: currentColor; clip-path: polygon(50% 0, 57% 43%, 100% 50%, 57% 57%, 50% 100%, 43% 57%, 0 50%, 43% 43%); }

/* The first page, where the book's own content lives. */
.leaf {
  left: calc(var(--t) * 0.5 - 2px * var(--g)); top: calc(var(--h) * -1 + 3px * var(--g));
  width: calc(var(--w) - 4px * var(--g)); height: calc(var(--h) - 6px * var(--g));
  transform: rotateY(90deg);
  background: linear-gradient(90deg, rgb(70 48 20 / .3), rgb(70 48 20 / .08) 6%, transparent 14%), var(--_clothtex) 0 0 / 96px 96px, var(--_paper);
  background-blend-mode: normal, soft-light, normal;
  visibility: hidden;
}
.book[data-out] .leaf { visibility: visible; }
.page {
  position: absolute; inset: 0; box-sizing: border-box; overflow: auto;
  padding: 26px 24px 22px 30px; color: var(--_text); font: 15px/1.55 var(--_serif);
  scrollbar-width: thin; outline: none; text-align: left;
}
.page:focus-visible { outline: 1.5px solid color-mix(in srgb, var(--_text) 32%, transparent); outline-offset: -9px; border-radius: 2px; }
::slotted(*) { display: block; margin: 0; }
.close {
  position: absolute; right: 8px; top: 8px; width: 30px; height: 30px; border-radius: 50%; border: 0; padding: 0;
  display: grid; place-items: center; cursor: pointer; color: var(--_text);
  background: color-mix(in srgb, var(--_text) 9%, transparent);
}
.close:hover { background: color-mix(in srgb, var(--_text) 16%, transparent); }
.close:focus-visible { outline: 2px solid var(--_text); outline-offset: 2px; }
.close svg { width: 12px; height: 12px; }
.pool { display: none; }
.measure { position: absolute; left: 0; top: 0; visibility: hidden; white-space: nowrap; pointer-events: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

interface View {
  spec: BookSpec;
  el: HTMLElement;
  root: HTMLElement;
  body: HTMLElement;
  board: HTMLElement;
  spine: HTMLButtonElement;
  page: HTMLElement;
  faces: { spine: HTMLElement; top: HTMLElement; back: HTMLElement; fore: HTMLElement; out: HTMLElement; inner: HTMLElement; leaf: HTMLElement };
  t: number;
  w: number;
  h: number;
  x: number;
  peek: number;
  peekV: number;
  hover: boolean;
  focus: boolean;
  lean: number;
  leanV: number;
  leanDir: -1 | 0 | 1;
  /** Last rendered transforms, to skip unchanged style writes. */
  last: { root: string; body: string; open: string; shade: string };
}

/**
 * `<ane-bookshelf>`: a row of 3D books on a wooden shelf. Each child element is one book: its
 * `data-*` attributes describe the spine and cover, and the element itself is the first page.
 * Hover nudges a book forward; a click (or Enter) hooks it off the shelf, the neighbour tips into
 * the gap and comes to rest against the next book, and the book turns its cover to you and
 * opens on its content. Escape, the close button or a click beside it puts it back.
 *
 * @attr book-height - height of the tallest books in px (default: half the element's height)
 * @attr open-scale - how much an open book is enlarged, `1`–`3`, default `1.5`
 * @attr duration - ms to take a book out and open it, default `1500`
 * @attr tilt - camera look-down in degrees, `0`–`30`, default `9`
 * @attr parallax - pointer parallax, `0`–`1`, default `0.5`
 * @attr lean - `on` (default) | `off`: neighbours tip into the gap
 * @attr bookends - `on` (default) | `off`
 * @attr open - index of the book to open (an input; the element does not reflect it)
 * @attr label - accessible name of the shelf, default `Bookshelf`
 * @attr seed - integer seed for default colours, styles and sizes
 * @attr wall, wood, foil - colours of the wall, the shelf and the gold foil (same as the CSS properties below)
 * @attr plate - name on an "Ex libris" bookplate inside every front cover (none by default)
 * @attr size - height (CSS length), default `440px`; speed - time scale; motion - `auto` | `reduce` | `full`
 * @cssprop --ane-shelf-wall, --ane-shelf-wood, --ane-shelf-foil, --ane-shelf-paper, --ane-shelf-text, --ane-shelf-focus, --ane-shelf-serif, --ane-shelf-sans
 * @fires ane-bookshelf-change - `detail: { index, state }` when a book starts or finishes opening or closing
 */
export class BookshelfElement extends EffectElement {
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'book-height', 'open-scale', 'duration', 'tilt', 'parallax', 'lean', 'bookends', 'open', 'label', 'seed', 'wall', 'wood', 'foil', 'plate'];
  }

  #scene: HTMLElement | null = null;
  #world: HTMLElement | null = null;
  #row: HTMLElement | null = null;
  #ends: HTMLElement[] = [];
  #drop: HTMLElement | null = null;
  #measure: HTMLElement | null = null;
  #views: View[] = [];
  #resize: ResizeObserver | null = null;
  #mutations: MutationObserver | null = null;
  #width = 0;
  #fit = 1;
  #floor = 0;
  #h0 = 220;
  /** Open size / shelf size: books are built at their open size (see the CSS note on --g). */
  #geo = 1;
  #open = { scale: 1.5, spread: 1, x: 0, y: -200, z: 80 };
  #active = -1;
  #p = 0;
  #dir: -1 | 0 | 1 = 0;
  #queued = -1;
  #lean = { index: -1, rest: 0 };
  #focusIndex = 0;
  #restoreFocus = false;
  #pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  #dirty = true;
  #layoutDirty = true;
  #initialOpenDone = false;

  /** The book elements (light DOM children). */
  get books(): HTMLElement[] {
    if (this.#views.length !== this.children.length) this.#collect();
    return this.#views.map((v) => v.el);
  }

  /** Index of the book that is out (opening, open or closing), or `-1`. */
  get openIndex(): number {
    return this.#dir < 0 && this.#queued >= 0 ? this.#queued : this.#active;
  }

  get state(): ShelfState {
    if (this.#active < 0) return 'closed';
    if (this.#dir > 0) return 'opening';
    if (this.#dir < 0) return 'closing';
    return this.#p >= 1 ? 'open' : 'closed';
  }

  /** How far the active book is along its path, 0 (on the shelf) – 1 (open). */
  get progress(): number {
    return this.#active < 0 ? 0 : this.#p;
  }

  /** Current lean of every book in radians (negative: tipping left). For tests and custom UI. */
  get leans(): number[] {
    return this.#views.map((v) => v.lean * v.leanDir);
  }

  /** Takes book `index` off the shelf and opens it (closing another one first). */
  open(index: number): void {
    const n = this.books.length;
    if (!n) return;
    const i = clamp(Math.round(index), 0, n - 1);
    if (this.#active === i && this.#dir >= 0) return;
    if (this.#active >= 0 && this.#active !== i) {
      this.#queued = i;
      this.#startClose();
      return;
    }
    this.#queued = -1;
    this.#startOpen(i);
  }

  /** Closes the open book and puts it back. */
  close(): void {
    this.#queued = -1;
    if (this.#active >= 0 && this.#dir >= 0) this.#startClose();
  }

  toggle(index: number): void {
    if (this.#active === index && this.#dir >= 0) this.close();
    else this.open(index);
  }

  protected build(root: ShadowRoot): void {
    root.innerHTML = `<style>${STYLE}</style>
      <div class="scene" part="scene">
        <div class="world">
          <div class="cavity"></div>
          <div class="plank-top" part="shelf"></div>
          <div class="plank-front"></div>
          <div class="drop"></div>
          <div class="row" role="list"></div>
        </div>
      </div>
      <slot class="pool"></slot><span class="measure" aria-hidden="true"></span>`;
    this.#scene = root.querySelector('.scene');
    this.#world = root.querySelector('.world');
    this.#row = root.querySelector('.row');
    this.#drop = root.querySelector('.drop');
    this.#measure = root.querySelector('.measure');
    const cloth = clothTexture();
    const wood = woodTexture();
    this.style.setProperty('--_clothtex', cloth ? `url("${cloth}")` : 'none');
    this.style.setProperty('--_woodtex', wood ? `url("${wood}")` : 'none');
    this.#syncLabel();
    for (const name of ['wall', 'wood', 'foil']) if (this.hasAttribute(name)) this.#syncColor(name, this.getAttribute(name));
    this.#collect();
    this.addEventListener('pointermove', this.#onPointerMove);
    this.addEventListener('pointerleave', this.#onPointerLeave);
    this.addEventListener('click', this.#onClick);
    this.addEventListener('keydown', this.#onKey);
    root.addEventListener('focusin', this.#onFocusIn);
    root.addEventListener('focusout', this.#onFocusOut);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.#resize && typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => {
        this.#layoutDirty = true;
        this.#layout();
      });
      this.#resize.observe(this);
    }
    if (!this.#mutations && typeof MutationObserver === 'function') {
      this.#mutations = new MutationObserver(() => this.#collect());
      this.#mutations.observe(this, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-title', 'data-author', 'data-color', 'data-ink', 'data-style', 'data-width', 'data-height', 'data-cover', 'data-motif'],
      });
    }
    this.#layout();
    this.#applyInitialOpen();
  }

  /** An `open` attribute in the markup opens that book without animation, as soon as the books exist. */
  #applyInitialOpen(): void {
    if (this.#initialOpenDone || !this.#views.length) return;
    this.#initialOpenDone = true;
    const initial = this.getAttribute('open');
    if (initial !== null && this.#active < 0) this.#openInstantly(parseNumber(initial, -1));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize?.disconnect();
    this.#resize = null;
    this.#mutations?.disconnect();
    this.#mutations = null;
  }

  protected override attributeChanged(name: string, _old: string | null, value: string | null): void {
    if (name === 'wall' || name === 'wood' || name === 'foil') {
      this.#syncColor(name, value);
      return;
    }
    if (name === 'label') this.#syncLabel();
    else if (name === 'seed' || name === 'plate') this.#collect(true);
    else if (name === 'open') {
      const i = value === null ? -1 : parseNumber(value, -1);
      if (i < 0) this.close();
      else this.open(i);
      return;
    } else if (name === 'lean' && this.getAttribute('lean') === 'off') {
      this.#views.forEach((v) => {
        v.lean = 0;
        v.leanV = 0;
      });
    }
    this.#layoutDirty = true;
    this.#layout();
  }

  protected override motionChanged(reduced: boolean): void {
    if (reduced) {
      if (this.#dir > 0) this.#p = 1;
      if (this.#dir !== 0) this.#settle();
      this.#views.forEach((v) => {
        v.peek = 0;
        v.peekV = 0;
      });
      this.#pointer.x = this.#pointer.y = this.#pointer.tx = this.#pointer.ty = 0;
      this.#snapLean();
    }
    this.#dirty = true;
    this.#render();
  }

  /** `wall`, `wood` and `foil` attributes are shorthands for the matching CSS custom properties. */
  #syncColor(name: string, value: string | null): void {
    if (value) this.style.setProperty(`--ane-shelf-${name}`, value);
    else this.style.removeProperty(`--ane-shelf-${name}`);
  }

  #syncLabel(): void {
    this.#row?.setAttribute('aria-label', this.getAttribute('label') || 'Bookshelf');
  }

  get #seed(): number {
    return parseNumber(this.getAttribute('seed'), 3);
  }

  /** Builds one 3D book per child element. Children keep their place; they are only given a slot name. */
  #collect(force = false): void {
    const row = this.#row;
    if (!row) return;
    const kids = [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement);
    const same = !force && kids.length === this.#views.length && kids.every((k, i) => this.#views[i]!.el === k);
    const specs = kids.map((k, i) => readBook(k, i, this.#seed));
    if (same) {
      // Only the look may have changed: refresh in place if any spec differs.
      const changed = specs.some((s, i) => JSON.stringify(s) !== JSON.stringify(this.#views[i]!.spec));
      if (!changed) return;
    }
    const activeEl = this.#active >= 0 ? this.#views[this.#active]?.el : null;
    row.textContent = '';
    this.#ends.forEach((e) => e.remove());
    this.#ends = [];
    this.#views = kids.map((el, i) => this.#makeBook(el, specs[i]!, i));
    for (const side of ['left', 'right']) {
      const end = document.createElement('div');
      end.className = `book end ${side}`;
      end.setAttribute('aria-hidden', 'true');
      end.innerHTML = `<div class="body"><div class="face e-front"></div><div class="face e-top"></div><div class="face e-side"></div></div>`;
      row.parentElement!.insertBefore(end, row);
      this.#ends.push(end);
    }
    // Keep the open book open if it is still here.
    const keep = activeEl ? kids.indexOf(activeEl) : -1;
    if (this.#active >= 0 && keep < 0) {
      this.#active = -1;
      this.#dir = 0;
      this.#p = 0;
      this.#queued = -1;
    } else if (keep >= 0) this.#active = keep;
    this.#focusIndex = clamp(this.#focusIndex, 0, Math.max(0, kids.length - 1));
    this.#views.forEach((v, i) => (v.spine.tabIndex = i === this.#focusIndex ? 0 : -1));
    this.#layoutDirty = true;
    this.#layout();
    if (this.isConnected) this.#applyInitialOpen();
  }

  #makeBook(el: HTMLElement, spec: BookSpec, i: number): View {
    const slot = `ane-book-${i}`;
    if (el.slot !== slot) el.slot = slot;
    const root = document.createElement('div');
    const foil = spec.ink === 'var(--_foil)' && (spec.style === 'cloth' || spec.style === 'leather');
    root.className = `book s-${spec.style}${foil ? ' foil' : ''}${spec.cover ? ' has-img' : ''}`;
    root.setAttribute('role', 'listitem');
    const c2 = spec.style === 'jacket' ? (luminance(spec.color) > 0.3 ? '#1d1a17' : '#f1e7d0') : spec.style === 'paper' ? '#b2452c' : spec.color;
    root.style.setProperty('--c', spec.color);
    root.style.setProperty('--c2', c2);
    root.style.setProperty('--ink2', luminance(c2) > 0.3 ? '#1d1a17' : '#f6efe0');
    root.style.setProperty('--ink', spec.ink);
    const id = `ane-page-${i}`;
    const plate = this.getAttribute('plate')?.trim() ?? '';
    const title = esc(spec.title);
    const author = esc(spec.author);
    const close = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    root.innerHTML = `
      <div class="body">
        <button class="face spine" part="spine" type="button" aria-expanded="false" aria-controls="${id}">
          <span class="sp-rule top" aria-hidden="true"></span>
          <span class="sp-title">${title}</span>${author ? `<span class="sr">, </span><span class="sp-author" aria-hidden="true">${esc(surname(spec.author))}</span><span class="sr">${author}</span>` : ''}
          <span class="sp-mark" aria-hidden="true"></span>
          <span class="sp-rule bottom" aria-hidden="true"></span>
        </button>
        <div class="face top" aria-hidden="true"></div>
        <div class="face back" aria-hidden="true"></div>
        <div class="face fore" aria-hidden="true"></div>
        <div class="face leaf">
          <div class="page" part="page" id="${id}" role="group" aria-label="${title}" tabindex="-1">
            <slot name="${slot}"></slot>
            <button class="close" part="close" type="button" aria-label="Close ${title}">${close}</button>
          </div>
        </div>
        <div class="board">
          <div class="face cv-out" aria-hidden="true">${spec.cover ? `<div class="cover-img" style="background-image:url('${encodeURI(spec.cover).replace(/'/g, '%27')}')"></div>` : ''}<div class="cv-art m-${spec.motif}"></div><div class="cv-title">${title}</div>${author ? `<div class="cv-author">${author}</div>` : ''}</div>
          <div class="face cv-in" aria-hidden="true">${plate ? `<div class="plate" part="plate"><span class="pl-ex">Ex libris</span><span class="pl-name">${esc(plate)}</span></div>` : ''}</div>
        </div>
      </div>`;
    this.#row!.append(root);
    const body = root.querySelector<HTMLElement>('.body')!;
    const spine = root.querySelector<HTMLButtonElement>('.spine')!;
    const view: View = {
      spec,
      el,
      root,
      body,
      board: root.querySelector<HTMLElement>('.board')!,
      spine,
      page: root.querySelector<HTMLElement>('.page')!,
      faces: {
        spine,
        top: root.querySelector<HTMLElement>('.top')!,
        back: root.querySelector<HTMLElement>('.back')!,
        fore: root.querySelector<HTMLElement>('.fore')!,
        out: root.querySelector<HTMLElement>('.cv-out')!,
        inner: root.querySelector<HTMLElement>('.cv-in')!,
        leaf: root.querySelector<HTMLElement>('.leaf')!,
      },
      t: 30,
      w: 140,
      h: 210,
      x: 0,
      peek: 0,
      peekV: 0,
      hover: false,
      focus: false,
      lean: 0,
      leanV: 0,
      leanDir: 0,
      last: { root: '', body: '', open: '', shade: '' },
    };
    spine.addEventListener('pointerenter', () => {
      view.hover = true;
      this.#dirty = true;
    });
    spine.addEventListener('pointerleave', () => {
      view.hover = false;
      this.#dirty = true;
    });
    spine.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = this.#views.indexOf(view);
      this.#restoreFocus = e.detail === 0; // keyboard activation
      this.toggle(k);
    });
    root.querySelector('.close')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#restoreFocus = true;
      this.close();
    });
    return view;
  }

  /** Geometry from the element's size and attributes: book sizes, row, shelf, open pose. */
  #layout(): void {
    if (!this.#layoutDirty || !this.#world) return;
    const rect = this.getBoundingClientRect();
    const W = rect.width;
    const H = rect.height;
    if (!(W > 0) || !(H > 0)) return;
    this.#layoutDirty = false;
    this.#width = W;
    const views = this.#views;
    const auto = clamp(H * 0.5, 90, 340);
    const h0 = parseNumber(this.getAttribute('book-height'), auto, 60, 600);
    this.#h0 = h0;
    const seed = this.#seed;
    views.forEach((v, i) => {
      const rnd = createRandom(seed * 31 + i * 977 + 5);
      v.h = Math.round(h0 * v.spec.height);
      v.w = Math.round(v.h * DEPTH_RATIO);
      v.t = Math.round(v.spec.thickness ?? h0 * (0.1 + rnd() * 0.1));
    });
    const ends = this.getAttribute('bookends') !== 'off' && views.length > 0;
    const row = rowLayout(
      views.map((v) => v.t),
      GAP,
      ends ? BOOKEND_T : 0,
    );
    views.forEach((v, i) => (v.x = row.x[i]!));
    const depth = Math.max(60, ...views.map((v) => v.w)) + 10;
    const pad = Math.min(24, W * 0.04);
    this.#fit = clamp((W - 2 * pad) / Math.max(1, row.width + 28), 0.35, 1);
    const fit = this.#fit;
    // The row sits a little below the middle; when the books are shrunk to fit, the shelf rises with them.
    this.#floor = Math.round(clamp(H * 0.55 + h0 * fit * 0.5, H * 0.6, H * 0.84));
    const len = (W - 2 * Math.min(10, W * 0.02)) / fit;
    const s = this.style;
    s.setProperty('--_floor', `${this.#floor}px`);
    s.setProperty('--_len', `${len.toFixed(1)}px`);
    s.setProperty('--_depth', `${depth}px`);
    s.setProperty('--_lip', '14px');
    s.setProperty('--_plank', `${Math.round(clamp(h0 * 0.09, 12, 26))}px`);
    s.setProperty('--_cave', `${Math.round(h0 * 1.2)}px`);

    // Open pose: centred at 46% of the height once the camera tilt and perspective are applied, and as
    // large as `open-scale` allows while the spread (or, on narrow screens, the right-hand page) fits.
    const want = parseNumber(this.getAttribute('open-scale'), 1.5, 1, 3);
    const z = 80;
    const cam: Camera = { perspective: PERSPECTIVE, eye: H * EYE, floor: this.#floor, fit, tilt: parseNumber(this.getAttribute('tilt'), 9, 0, 30) };
    const y = solveHeight(H * 0.46, z, cam);
    const mag = project(y, z, cam).mag;
    const wMax = Math.max(...views.map((v) => v.w), 1);
    const hMax = Math.max(...views.map((v) => v.h), 1);
    // `open-scale` is relative to a full-size book: on a narrow screen the row is shrunk to fit, but an
    // open book should still read at the same size, so the scale makes up for `fit` (within the limits).
    const spreadFits = 2 * wMax * want * mag <= W * 0.9;
    const byWidth = spreadFits ? (W * 0.9) / (2 * wMax * fit * mag) : (W - 2 * pad - 16) / (wMax * fit * mag);
    const byHeight = (H * 0.8) / (hMax * fit * mag);
    const scale = clamp(Math.min(want / fit, byWidth, byHeight), 0.6, 5);
    this.#open = { scale, spread: spreadFits ? 1 : 0, x: 0, y, z };
    // Books are built at their open size and shrunk onto the shelf (see the CSS note on --g).
    const g = Math.max(1, scale * fit * mag);
    this.#geo = g;
    s.setProperty('--g', g.toFixed(4));
    s.setProperty('--_eye', `${(EYE * 100).toFixed(1)}%`);
    s.setProperty('--_persp', `${PERSPECTIVE}px`);

    views.forEach((v) => {
      const st = v.root.style;
      st.setProperty('--t', `${(v.t * g).toFixed(2)}px`);
      st.setProperty('--w', `${(v.w * g).toFixed(2)}px`);
      st.setProperty('--h', `${(v.h * g).toFixed(2)}px`);
      st.setProperty('--fs', `${(clamp(v.t * 0.42, 8.5, 15) * g).toFixed(2)}px`);
      v.last.root = v.last.body = v.last.open = v.last.shade = '';
      this.#staticShade(v);
    });
    views.forEach((v) => this.#fitSpine(v));
    if (ends) {
      const hb = Math.round(h0 * 0.56);
      const wb = Math.round(depth * 0.62);
      this.#ends.forEach((end, k) => {
        end.hidden = false;
        const x = row.ends[k]!;
        end.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
        const b = end.firstElementChild as HTMLElement;
        const [front, top, side] = [...b.children] as HTMLElement[];
        Object.assign(front!.style, { left: `${-BOOKEND_T / 2}px`, top: `${-hb}px`, width: `${BOOKEND_T}px`, height: `${hb}px`, borderRadius: '3px 3px 0 0' });
        Object.assign(top!.style, { left: `${-BOOKEND_T / 2}px`, top: `${-hb}px`, width: `${BOOKEND_T}px`, height: `${wb}px`, transform: `translateZ(${-wb}px) rotateX(90deg)` });
        // The inner side faces the books.
        const inner = k === 0 ? BOOKEND_T / 2 : -BOOKEND_T / 2;
        Object.assign(side!.style, {
          left: `${inner}px`,
          top: `${-hb}px`,
          width: `${wb}px`,
          height: `${hb}px`,
          transform: k === 0 ? `rotateY(90deg)` : `translateZ(${-wb}px) rotateY(-90deg)`,
        });
      });
    } else this.#ends.forEach((e) => (e.hidden = true));
    this.#ensureLeanTarget();
    this.#dirty = true;
    this.#render();
  }

  /**
   * Sets the spine type like a binder would: the title on one line at the spine's size; on thick
   * spines, two lines a little smaller; otherwise one line shrunk to fit. The surname shrinks to fit
   * too, and is dropped only when the title would otherwise get too small. Every step is measured.
   */
  #fitSpine(v: View): void {
    const title = v.spine.querySelector<HTMLElement>('.sp-title');
    if (!title) return;
    // Sizes are in the book's own (open-size) pixels: shelf pixels times --g.
    const g = this.#geo;
    const base = clamp(v.t * 0.42, 8.5, 15) * g;
    const st = title.style;
    const author = v.spine.querySelector<HTMLElement>('.sp-author');
    // Room along the spine for one line of `el` (its box minus padding), and the length its text needs.
    // scrollHeight is rounded and never below clientHeight, so sub-pixel overflow (which still draws an
    // ellipsis) is invisible to it: measure the text itself on an untransformed span instead.
    const room = (el: HTMLElement): number => {
      const cs = getComputedStyle(el);
      return el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    };
    const need = (el: HTMLElement): number => this.#textLength(el);
    const SLACK = 1.5 * g;
    const set = (size: number, lines: 1 | 2): void => {
      st.fontSize = `${size.toFixed(2)}px`;
      st.whiteSpace = lines === 2 ? 'normal' : '';
      st.lineHeight = lines === 2 ? '1.08' : '';
    };
    const fitsOne = (): boolean => need(title) <= room(title) - SLACK;
    // One line, shrunk so its measured length fits (length is proportional to the font size).
    const shrink = (min: number): boolean => {
      set(base, 1);
      const size = Math.max(min, (base * (room(title) - SLACK)) / Math.max(1, need(title)));
      set(Math.min(base, size), 1);
      return fitsOne();
    };
    if (author) {
      author.style.display = '';
      author.style.fontSize = '';
      const a = parseFloat(getComputedStyle(author).fontSize);
      const len = need(author);
      const fit = room(author) - SLACK;
      if (len > fit) {
        const size = (a * fit) / Math.max(1, len);
        // A name that cannot be set legibly is left off rather than cut short.
        if (size < 6.5 * g) author.style.display = 'none';
        else author.style.fontSize = `${size.toFixed(2)}px`;
      }
    }
    set(base, 1);
    if (!title.clientHeight || fitsOne()) return;
    const hasAuthor = !!author && author.style.display !== 'none';
    for (const withAuthor of [true, false]) {
      if (withAuthor && !hasAuthor) continue;
      if (author) author.style.display = withAuthor ? '' : 'none';
      else if (!withAuthor) break;
      set(base, 1);
      if (fitsOne()) return;
      if (v.t >= 30) {
        for (const k of [0.8, 0.7, 0.62]) {
          set(base * k, 2);
          if (title.scrollHeight <= title.clientHeight && title.scrollWidth <= (v.t - 5) * g && title.scrollWidth <= base * k * 1.08 * 2 + 2) return;
        }
      }
      if (shrink((withAuthor ? 0.72 : 0) * base || 7.5 * g)) return;
    }
    shrink(7 * g);
  }

  /** Inline length (px, unrounded) of an element's text in its current font, measured on an untransformed span. */
  #textLength(el: HTMLElement): number {
    const m = this.#measure;
    if (!m) return el.scrollHeight;
    const cs = getComputedStyle(el);
    m.style.font = cs.font;
    m.style.letterSpacing = cs.letterSpacing;
    m.style.textTransform = cs.textTransform;
    m.textContent = el.textContent ?? '';
    return m.getBoundingClientRect().width;
  }

  #staticShade(v: View): void {
    const set = (el: HTMLElement, n: [number, number, number]): void => el.style.setProperty('--shade', faceShade(n, 0).toFixed(3));
    set(v.faces.spine, [0, 0, 1]);
    set(v.faces.top, [0, -1, 0]);
    set(v.faces.back, [-1, 0, 0]);
    set(v.faces.fore, [0, 0, -1]);
    set(v.faces.out, [1, 0, 0]);
    set(v.faces.inner, [-1, 0, 0]);
    set(v.faces.leaf, [1, 0, 0]);
  }

  #poseOptions(v: View): PoseOptions {
    const o = this.#open;
    return {
      thickness: v.t,
      depth: v.w,
      height: v.h,
      to: { x: o.x - v.x, y: o.y, z: o.z },
      scale: o.scale,
      cover: OPEN_ANGLE,
      recline: 7,
      spread: o.spread,
    };
  }

  /** Picks which neighbour tips into the gap left by the active book, and how far. */
  #ensureLeanTarget(): void {
    const i = this.#active;
    const views = this.#views;
    this.#lean = { index: -1, rest: 0 };
    views.forEach((v) => (v.leanDir = 0));
    if (i < 0 || this.getAttribute('lean') === 'off' || views.length < 2) return;
    const ends = this.getAttribute('bookends') !== 'off';
    const endH = Math.round(this.#h0 * 0.56);
    const gap = views[i]!.t + 2 * GAP;
    let leaner = -1;
    let dir: -1 | 1 = -1;
    let partner = 0;
    if (i + 1 < views.length) {
      leaner = i + 1;
      dir = -1;
      partner = i > 0 ? views[i - 1]!.h : ends ? endH : 0;
    } else {
      leaner = i - 1;
      dir = 1;
      partner = ends ? endH : 0;
    }
    const rest = leanAngle(gap, views[leaner]!.h, partner);
    if (rest <= 0) return;
    this.#lean = { index: leaner, rest };
    views[leaner]!.leanDir = dir;
  }

  #startOpen(i: number): void {
    const v = this.#views[i];
    if (!v) return;
    this.#active = i;
    this.#dir = 1;
    this.#focusIndex = i;
    this.#views.forEach((w, k) => (w.spine.tabIndex = k === i ? 0 : -1));
    this.#ensureLeanTarget();
    v.root.toggleAttribute('data-out', true);
    v.spine.setAttribute('aria-expanded', 'true');
    this.#emit(i, 'opening');
    if (this.#restoreFocus || this.#focusWithin()) v.page.focus({ preventScroll: true });
    this.#restoreFocus = false;
    if (this.reducedMotion) {
      this.#p = 1;
      this.#settle();
    }
    this.#dirty = true;
  }

  #startClose(): void {
    const i = this.#active;
    const v = this.#views[i];
    if (!v) return;
    this.#dir = -1;
    v.spine.setAttribute('aria-expanded', 'false');
    this.#emit(i, 'closing');
    const pageHasFocus = v.page.matches(':focus-within') || v.el.matches(':focus-within');
    if (this.#restoreFocus || pageHasFocus) v.spine.focus({ preventScroll: true });
    this.#restoreFocus = false;
    if (this.reducedMotion) {
      this.#p = 0;
      this.#settle();
    }
    this.#dirty = true;
  }

  #openInstantly(i: number): void {
    const n = this.books.length;
    if (i < 0 || i >= n) return;
    this.#startOpen(i);
    this.#p = 1;
    this.#settle();
    this.#snapLean();
  }

  /** Finishes the current transition (end of the path reached). */
  #settle(): void {
    const i = this.#active;
    const v = this.#views[i];
    if (!v) return;
    if (this.#dir > 0) {
      this.#p = 1;
      this.#dir = 0;
      if (this.reducedMotion) this.#snapLean();
      this.#emit(i, 'open');
    } else if (this.#dir < 0) {
      this.#p = 0;
      this.#dir = 0;
      this.#active = -1;
      v.root.removeAttribute('data-out');
      this.#views.forEach((w) => {
        w.lean = 0;
        w.leanV = 0;
      });
      this.#lean = { index: -1, rest: 0 };
      this.#emit(i, 'closed');
      const next = this.#queued;
      this.#queued = -1;
      if (next >= 0) this.#startOpen(next);
    }
    this.#dirty = true;
  }

  #snapLean(): void {
    const { index, rest } = this.#lean;
    this.#views.forEach((v, k) => {
      v.lean = k === index && this.#active >= 0 && this.#p >= 1 ? rest : 0;
      v.leanV = 0;
    });
  }

  #emit(index: number, state: ShelfState): void {
    this.dispatchEvent(new CustomEvent('ane-bookshelf-change', { detail: { index, state }, bubbles: true, composed: true }));
  }

  #focusWithin(): boolean {
    return this.matches(':focus-within');
  }

  #onPointerMove = (e: PointerEvent): void => {
    if (this.reducedMotion || !this.#width) return;
    const r = this.getBoundingClientRect();
    this.#pointer.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    this.#pointer.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    this.#dirty = true;
  };

  #onPointerLeave = (): void => {
    this.#pointer.tx = 0;
    this.#pointer.ty = 0;
    this.#views.forEach((v) => (v.hover = false));
    this.#dirty = true;
  };

  /** A click beside the open book (not on it, not on a spine) puts it back. */
  #onClick = (e: MouseEvent): void => {
    if (this.#active < 0 || this.#dir < 0) return;
    const v = this.#views[this.#active]!;
    const path = e.composedPath();
    if (path.includes(v.body) || path.includes(v.el)) return;
    this.close();
  };

  #onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.#active >= 0 && this.#dir >= 0) {
      e.preventDefault();
      this.#restoreFocus = true;
      this.close();
      return;
    }
    const k = this.#views.findIndex((v) => v.spine === this.shadowRoot?.activeElement);
    if (k < 0) return;
    const n = this.#views.length;
    const to = ({ ArrowRight: k + 1, ArrowDown: k + 1, ArrowLeft: k - 1, ArrowUp: k - 1, Home: 0, End: n - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = clamp(to, 0, n - 1);
    this.#focusIndex = next;
    this.#views.forEach((v, i) => (v.spine.tabIndex = i === next ? 0 : -1));
    this.#views[next]!.spine.focus({ preventScroll: true });
  };

  #onFocusIn = (e: Event): void => {
    const t = e.target as HTMLElement;
    this.#views.forEach((v) => (v.focus = v.spine === t && v.spine.matches(':focus-visible')));
    this.#dirty = true;
  };

  #onFocusOut = (): void => {
    queueMicrotask(() => {
      const a = this.shadowRoot?.activeElement;
      this.#views.forEach((v) => (v.focus = v.spine === a && v.spine.matches(':focus-visible')));
      this.#dirty = true;
    });
  };

  protected tick(deltaMs: number): void {
    if (this.#layoutDirty) this.#layout();
    const dt = Math.min(deltaMs, 64);
    const reduced = this.reducedMotion;
    let moving = false;

    if (this.#dir !== 0 && this.#active >= 0) {
      const duration = parseNumber(this.getAttribute('duration'), 1500, 200, 8000);
      const rate = this.#dir > 0 ? 1 : 1.18; // putting a book back is a little brisker
      this.#p = clamp(this.#p + (this.#dir * rate * dt) / duration, 0, 1);
      if ((this.#dir > 0 && this.#p >= 1) || (this.#dir < 0 && this.#p <= 0)) this.#settle();
      moving = true;
    }

    // Hover nudges.
    for (const v of this.#views) {
      const want = !reduced && (v.hover || v.focus) && this.#views.indexOf(v) !== this.#active ? 1 : 0;
      if (reduced) {
        v.peek = 0;
        v.peekV = 0;
        continue;
      }
      if (v.peek !== want || Math.abs(v.peekV) > 1e-4) {
        [v.peek, v.peekV] = springStep(v.peek, v.peekV, want, dt, 260, 24);
        if (Math.abs(v.peek - want) < 0.002 && Math.abs(v.peekV) < 0.01) {
          v.peek = want;
          v.peekV = 0;
        }
        moving = true;
      }
    }

    // The neighbour falls into the gap once the active book is clear, and is pushed back up when it returns.
    const li = this.#lean.index;
    if (li >= 0 && this.#active >= 0) {
      const lv = this.#views[li]!;
      const av = this.#views[this.#active]!;
      const pose = bookPose(this.#p, this.#poseOptions(av));
      const rest = this.#lean.rest;
      if (reduced) {
        lv.lean = this.#p >= 1 ? rest : 0;
        lv.leanV = 0;
      } else if (this.#dir < 0) {
        const room = clamp((pose.clear + av.w * 0.35) / (16 + av.w * 0.35), 0, 1);
        const limit = rest * room * room * (3 - 2 * room);
        if (lv.lean > limit) {
          lv.lean = limit;
          lv.leanV = 0;
          moving = true;
        }
      } else if (pose.clear > 0 && (lv.lean < rest || lv.leanV !== 0)) {
        const k = (3 * 9810 * 0.42) / (2 * Math.max(60, lv.h)); // 0.42 px per mm keeps the fall readable on screen
        if (lv.lean === 0 && lv.leanV === 0) lv.leanV = 0.5;
        [lv.lean, lv.leanV] = fallStep(lv.lean, lv.leanV, rest, dt, k);
        moving = true;
      }
    }

    // Pointer parallax.
    const amount = reduced ? 0 : parseNumber(this.getAttribute('parallax'), 0.5, 0, 1);
    const tx = this.#pointer.tx * amount;
    const ty = this.#pointer.ty * amount;
    if (Math.abs(this.#pointer.x - tx) > 1e-4 || Math.abs(this.#pointer.y - ty) > 1e-4) {
      this.#pointer.x = reduced ? tx : damp(this.#pointer.x, tx, 6, dt);
      this.#pointer.y = reduced ? ty : damp(this.#pointer.y, ty, 6, dt);
      if (Math.abs(this.#pointer.x - tx) < 1e-4) this.#pointer.x = tx;
      if (Math.abs(this.#pointer.y - ty) < 1e-4) this.#pointer.y = ty;
      moving = true;
    }

    if (moving || this.#dirty) this.#render();
  }

  #render(): void {
    this.#dirty = false;
    const world = this.#world;
    if (!world || !this.#width) return;
    const tilt = parseNumber(this.getAttribute('tilt'), 9, 0, 30);
    const px = this.#pointer.x;
    const py = this.#pointer.y;
    world.style.transform = `scale3d(${this.#fit.toFixed(4)}, ${this.#fit.toFixed(4)}, ${this.#fit.toFixed(4)}) rotateX(${(-tilt + py * 2.2).toFixed(3)}deg) rotateY(${(px * 5).toFixed(3)}deg)`;

    let dropOpacity = 0;
    this.#views.forEach((v, i) => {
      const active = i === this.#active;
      const opts = this.#poseOptions(v);
      const pose: BookPose = active ? bookPose(this.#p, opts, 0) : restPose(opts, v.peek);
      // Lean about the bottom corner on the gap side.
      let rootT = `translate3d(${v.x.toFixed(2)}px, 0px, 0px)`;
      if (v.lean > 1e-5 && v.leanDir !== 0) {
        const pivot = (v.t / 2) * v.leanDir;
        rootT += ` translateX(${pivot.toFixed(2)}px) rotateZ(${((v.lean * v.leanDir * 180) / Math.PI).toFixed(3)}deg) translateX(${(-pivot).toFixed(2)}px)`;
      }
      if (rootT !== v.last.root) {
        v.root.style.transform = rootT;
        v.last.root = rootT;
      }
      const bodyT = poseTransform(pose, v.h * this.#geo, v.w * this.#geo, this.#geo);
      if (bodyT !== v.last.body) {
        v.body.style.transform = bodyT;
        v.last.body = bodyT;
      }
      const open = pose.cover.toFixed(2);
      if (open !== v.last.open) {
        v.board.style.setProperty('--open', open);
        v.last.open = open;
      }
      if (active) {
        const key = `${pose.yaw.toFixed(1)}|${pose.recline.toFixed(1)}|${open}`;
        if (key !== v.last.shade) {
          v.last.shade = key;
          const sh = (el: HTMLElement, n: [number, number, number]): void => el.style.setProperty('--shade', faceShade(n, pose.yaw, pose.recline).toFixed(3));
          const a = (pose.cover * Math.PI) / 180;
          sh(v.faces.spine, [0, 0, 1]);
          sh(v.faces.top, [0, -1, 0]);
          sh(v.faces.back, [-1, 0, 0]);
          sh(v.faces.fore, [0, 0, -1]);
          sh(v.faces.out, [Math.cos(a), 0, Math.sin(a)]);
          sh(v.faces.inner, [-Math.cos(a), 0, -Math.sin(a)]);
          sh(v.faces.leaf, [1, 0, 0]);
        }
        // Soft shadow of the lifted book on the spines behind it.
        const lift = clamp((pose.clear + 16) / 60, 0, 1) * clamp((pose.scale - 1) / Math.max(0.01, this.#open.scale - 1) + 0.4, 0, 1);
        dropOpacity = lift * 0.85;
        if (this.#drop) {
          const wide = v.w * pose.scale * (1 + clamp(pose.cover / OPEN_ANGLE, 0, 1) * this.#open.spread);
          const tall = v.h * pose.scale;
          const cx = v.x + pose.x + 18 - (v.w * pose.scale * this.#open.spread * clamp(pose.cover / OPEN_ANGLE, 0, 1)) / 2;
          const cy = pose.y + 26;
          this.#drop.style.width = `${(wide * 1.25).toFixed(1)}px`;
          this.#drop.style.height = `${(tall * 1.2).toFixed(1)}px`;
          this.#drop.style.transform = `translate3d(${(cx - wide * 0.625).toFixed(1)}px, ${(cy - tall * 0.6).toFixed(1)}px, 2px)`;
        }
      } else if (v.last.shade) {
        v.last.shade = '';
        this.#staticShade(v);
      }
    });
    if (this.#drop) this.#drop.style.opacity = dropOpacity.toFixed(3);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ane-bookshelf': BookshelfElement;
  }
  interface HTMLElementEventMap {
    'ane-bookshelf-change': CustomEvent<{ index: number; state: ShelfState }>;
  }
}

/** Registers `<ane-bookshelf>` (or a custom tag name). Safe to call more than once. */
export function defineBookshelf(tag = 'ane-bookshelf'): void {
  defineElement(tag, BookshelfElement);
}
