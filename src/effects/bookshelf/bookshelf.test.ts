import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTickerStats } from '../../core/ticker';
import { BookshelfElement, luminance, readBook, surname } from './index';
import {
  bookPose,
  fallStep,
  faceShade,
  leanAngle,
  poseTransform,
  project,
  restPose,
  rowLayout,
  seg,
  smoother,
  solveHeight,
  swing,
  type PoseOptions,
} from './shelf-math';

const opts: PoseOptions = { thickness: 30, depth: 140, height: 210, to: { x: -60, y: -190, z: 80 }, scale: 1.5, cover: 160, recline: 7, spread: 1 };

describe('bookshelf geometry', () => {
  it('eases with smooth ends', () => {
    expect(seg(0.5, 0, 1)).toBe(0.5);
    expect(seg(-1, 0, 1)).toBe(0);
    expect(seg(2, 0.2, 0.4)).toBe(1);
    expect(smoother(0)).toBe(0);
    expect(smoother(1)).toBe(1);
    expect(smoother(0.5)).toBeCloseTo(0.5, 9);
    // Zero slope at both ends: tiny steps barely move.
    expect(smoother(0.01)).toBeLessThan(1e-4);
    expect(1 - smoother(0.99)).toBeLessThan(1e-4);
    // The cover swing overshoots a little, then settles exactly.
    expect(swing(1)).toBeCloseTo(1, 9);
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => swing(i / 49)))).toBeGreaterThan(1);
  });

  it('lays books out side by side, centred, between bookends', () => {
    const row = rowLayout([20, 40, 30], 2, 8);
    expect(row.width).toBe(8 + 2 + 20 + 2 + 40 + 2 + 30 + 2 + 8);
    expect(row.x[0]! + row.x[2]!).toBeCloseTo(row.x[1]! * 2 + (30 - 20) / 2 - (40 - 25) * 0 - 5 + 5, 9);
    // Neighbours touch with exactly one gap between them.
    expect(row.x[1]! - 20 - row.x[0]!).toBeCloseTo(2 + 20 / 2 + 40 / 2 - 20, 9);
    expect(row.x[1]! - row.x[0]!).toBeCloseTo(10 + 2 + 20, 9);
    expect(row.ends[0]).toBeCloseTo(-row.width / 2 + 4, 9);
    expect(row.ends[1]).toBeCloseTo(row.width / 2 - 4, 9);
    // Centred: the outer edges are symmetric.
    expect(row.x[0]! - 10).toBeCloseTo(-row.width / 2 + 10, 9);
    expect(rowLayout([10], 2, 0)).toEqual({ x: [0], width: 10, ends: [-5, 5] });
  });

  it('tips a book until its corner meets the neighbour, or its side meets a shorter one', () => {
    // Tall neighbour: the top corner touches its side, sin θ = gap / h.
    expect(leanAngle(30, 200, 210)).toBeCloseTo(Math.asin(30 / 200), 9);
    // Short neighbour (a bookend): the leaning side rests on its top corner, tan θ = gap / h'.
    expect(leanAngle(30, 200, 110)).toBeCloseTo(Math.atan(30 / 110), 9);
    // Nothing to lean on, no gap, or a gap so wide the book would fall flat (clamped).
    expect(leanAngle(30, 200, 0)).toBe(0);
    expect(leanAngle(0, 200, 200)).toBe(0);
    expect(leanAngle(400, 200, 200)).toBeCloseTo(0.62, 9);
  });

  it('lets a falling book come to rest on its neighbour', () => {
    let a = 0;
    let v = 0.5;
    let bounced = false;
    for (let i = 0; i < 200; i++) {
      [a, v] = fallStep(a, v, 0.2, 16, 30);
      if (v < 0) bounced = true;
      expect(a).toBeLessThanOrEqual(0.2);
    }
    expect(bounced).toBe(true);
    expect(a).toBeCloseTo(0.2, 3);
    expect(v).toBe(0);
  });

  it('starts at the shelf pose and ends turned, enlarged and open', () => {
    const start = bookPose(0, opts);
    const rest = restPose(opts);
    for (const k of ['x', 'y', 'z', 'yaw', 'scale', 'tip', 'cover'] as const) expect(start[k]).toBeCloseTo(rest[k], 9);
    expect(start.clear).toBe(-140);
    const end = bookPose(1, opts);
    expect(end.yaw).toBeCloseTo(-90, 9);
    expect(end.scale).toBeCloseTo(1.5, 9);
    expect(end.cover).toBeCloseTo(160, 9);
    expect(end.recline).toBeCloseTo(7, 9);
    expect(end.y).toBeCloseTo(-190, 9);
    expect(end.z).toBeCloseTo(80, 9);
    // The spread is centred on the target: the cover centre sits half a (scaled) cover to the right.
    const opened = (1 - Math.cos((160 * Math.PI) / 180)) / 2;
    expect(end.x).toBeCloseTo(-60 + 70 * 1.5 * opened, 9);
  });

  it('moves continuously along the whole path (no jumps between phases)', () => {
    let prev = bookPose(0, opts);
    for (let i = 1; i <= 400; i++) {
      const next = bookPose(i / 400, opts);
      expect(Math.abs(next.x - prev.x)).toBeLessThan(4);
      expect(Math.abs(next.y - prev.y)).toBeLessThan(4);
      expect(Math.abs(next.z - prev.z)).toBeLessThan(4);
      expect(Math.abs(next.yaw - prev.yaw)).toBeLessThan(2);
      expect(Math.abs(next.cover - prev.cover)).toBeLessThan(4);
      prev = next;
    }
    // The book is clear of the shelf before it turns.
    for (let p = 0; p <= 1; p += 0.01) {
      const pose = bookPose(p, opts);
      if (pose.yaw < -1) expect(pose.clear).toBeGreaterThan(0);
    }
  });

  it('builds books at their open size and shrinks them onto the shelf', () => {
    const css = poseTransform(restPose(opts), 210 * 1.6, 140 * 1.6, 1.6);
    expect(css).toContain('scale3d(0.6250, 0.6250, 0.6250)');
    expect(css).toContain('translate3d(0px, 168.0000px, 112.0000px)');
    // Open at the build scale: drawn 1:1.
    const open = poseTransform({ ...bookPose(1, opts), scale: 1.6 }, 336, 224, 1.6);
    expect(open).toContain('scale3d(1.0000, 1.0000, 1.0000)');
  });

  it('lights faces that turn towards the lamp', () => {
    const spine = faceShade([0, 0, 1], 0);
    const top = faceShade([0, -1, 0], 0);
    const away = faceShade([1, 0, 0], 0);
    expect(top).toBeLessThan(spine);
    expect(spine).toBeLessThan(away);
    // Turned -90°, the front cover faces the viewer like the spine did.
    expect(faceShade([1, 0, 0], -90)).toBeCloseTo(spine, 9);
    for (const s of [spine, top, away]) {
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(0.6);
    }
  });

  it('projects through the tilted camera and solves for a target height', () => {
    const cam = { perspective: 1700, eye: 50, floor: 350, fit: 0.9, tilt: 9 };
    const y = solveHeight(200, 80, cam);
    expect(project(y, 80, cam).y).toBeCloseTo(200, 3);
    // Closer than the shelf means larger.
    expect(project(y, 80, cam).mag).toBeGreaterThan(1);
    expect(project(0, 0, { ...cam, tilt: 0 })).toEqual({ y: 350, mag: 1 });
  });
});

describe('book data', () => {
  it('reads data attributes and fills the rest from the seed', () => {
    const el = document.createElement('article');
    el.innerHTML = '<h3>Heading title</h3>';
    el.dataset.author = 'Ada Novak';
    el.dataset.color = '#123456';
    el.dataset.style = 'leather';
    el.dataset.width = '40';
    el.dataset.height = '0.9';
    el.dataset.motif = 'moon';
    const spec = readBook(el, 0, 3);
    expect(spec).toMatchObject({ title: 'Heading title', author: 'Ada Novak', color: '#123456', style: 'leather', thickness: 40, height: 0.9, motif: 'moon', cover: null });
    // Same seed, same defaults; another seed or index, (almost certainly) another book.
    const bare = document.createElement('article');
    expect(readBook(bare, 2, 9)).toEqual(readBook(bare, 2, 9));
    expect(readBook(bare, 2, 9).title).toBe('Volume 3');
    const looks = new Set(Array.from({ length: 8 }, (_, i) => JSON.stringify(readBook(bare, i, 9))));
    expect(looks.size).toBeGreaterThan(4);
  });

  it('picks legible lettering and spine names', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 6);
    expect(luminance('#000')).toBe(0);
    const light = document.createElement('div');
    light.dataset.color = '#efe4cc';
    light.dataset.style = 'cloth';
    expect(readBook(light, 0, 1).ink).toBe('#2a211a');
    const dark = document.createElement('div');
    dark.dataset.color = '#1f4a3c';
    dark.dataset.style = 'cloth';
    expect(readBook(dark, 0, 1).ink).toBe('var(--_foil)');
    expect(surname('  Saoirse  Byrne ')).toBe('Byrne');
    expect(surname('Plato')).toBe('Plato');
  });
});

describe('<ane-bookshelf>', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  const shelf = (attrs = ''): BookshelfElement => {
    document.body.innerHTML = `<ane-bookshelf ${attrs}>
      <article data-title="Kindling" data-author="Ada Novak"><a href="#k">Read</a></article>
      <article data-title="Small Hours" data-author="Theo Marchetti"></article>
      <article data-title="Hearth" data-author="Saoirse Byrne"></article>
    </ane-bookshelf>`;
    const el = document.querySelector<BookshelfElement>('ane-bookshelf')!;
    // Children parsed after the upgrade arrive through a MutationObserver; `books` collects them at once.
    expect(el.books).toHaveLength(3);
    return el;
  };
  const spines = (el: BookshelfElement): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.spine')];

  it('turns every child into a book with an accessible spine button', () => {
    const el = shelf('label="Staff picks"');
    expect(el).toBeInstanceOf(BookshelfElement);
    const list = el.shadowRoot!.querySelector('[role="list"]')!;
    expect(list.getAttribute('aria-label')).toBe('Staff picks');
    expect(list.querySelectorAll('[role="listitem"]')).toHaveLength(3);
    const s = spines(el);
    expect(s).toHaveLength(3);
    expect(s[0]!.textContent!.replace(/\s+/g, ' ')).toContain('Kindling');
    expect(s[0]!.textContent).toContain('Ada Novak');
    expect(s.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    expect(s.every((b) => b.getAttribute('aria-expanded') === 'false')).toBe(true);
    // Children are projected into their own page; the page is labelled and has a close button.
    expect(el.books.map((b) => b.slot)).toEqual(['ane-book-0', 'ane-book-1', 'ane-book-2']);
    const page = el.shadowRoot!.querySelector('#ane-page-2')!;
    expect(page.getAttribute('role')).toBe('group');
    expect(page.getAttribute('aria-label')).toBe('Hearth');
    expect(page.querySelector('.close')!.getAttribute('aria-label')).toBe('Close Hearth');
    expect(s[2]!.getAttribute('aria-controls')).toBe('ane-page-2');
  });

  it('opens and closes a book (instantly under reduced motion) and reports each state', () => {
    const el = shelf('motion="reduce"');
    const events: string[] = [];
    el.addEventListener('ane-bookshelf-change', (e) => events.push(`${e.detail.index}:${e.detail.state}`));
    expect(el.state).toBe('closed');
    el.open(1);
    expect(el.state).toBe('open');
    expect(el.openIndex).toBe(1);
    expect(el.progress).toBe(1);
    expect(spines(el)[1]!.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot!.querySelectorAll('.row > .book')[1]!.hasAttribute('data-out')).toBe(true);
    // The next book tips into the gap.
    expect(el.leans[2]).toBeLessThan(0);
    expect(el.leans[0]).toBe(0);
    el.close();
    expect(el.state).toBe('closed');
    expect(el.openIndex).toBe(-1);
    expect(el.leans.every((l) => l === 0)).toBe(true);
    expect(events).toEqual(['1:opening', '1:open', '1:closing', '1:closed']);
  });

  it('puts one book back before taking another down', () => {
    const el = shelf('motion="reduce"');
    const events: string[] = [];
    el.addEventListener('ane-bookshelf-change', (e) => events.push(`${e.detail.index}:${e.detail.state}`));
    el.open(0);
    el.open(2);
    expect(el.openIndex).toBe(2);
    expect(el.state).toBe('open');
    expect(events).toEqual(['0:opening', '0:open', '0:closing', '0:closed', '2:opening', '2:open']);
    // The last book has no right neighbour: the one on its left tips the other way.
    expect(el.leans[1]).toBeGreaterThan(0);
    el.toggle(2);
    expect(el.state).toBe('closed');
  });

  it('animates the way out and back over `duration`', () => {
    const el = shelf('motion="full" duration="1000"');
    el.open(0);
    expect(el.state).toBe('opening');
    vi.advanceTimersByTime(500);
    expect(el.progress).toBeGreaterThan(0.3);
    expect(el.progress).toBeLessThan(0.7);
    vi.advanceTimersByTime(700);
    expect(el.state).toBe('open');
    el.close();
    expect(el.state).toBe('closing');
    vi.advanceTimersByTime(1000);
    expect(el.state).toBe('closed');
  });

  it('honours lean="off", the open attribute and Escape', () => {
    const el = shelf('motion="reduce" lean="off" open="1"');
    expect(el.state).toBe('open');
    expect(el.openIndex).toBe(1);
    expect(el.leans.every((l) => l === 0)).toBe(true);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(el.state).toBe('closed');
    el.setAttribute('open', '2');
    expect(el.openIndex).toBe(2);
    el.removeAttribute('open');
    expect(el.state).toBe('closed');
  });

  it('maps colour attributes to its custom properties and prints a bookplate', () => {
    const el = shelf('wall="#101820" wood="#5a3a22" foil="#c0c0c0" plate="Marginalia"');
    expect(el.style.getPropertyValue('--ane-shelf-wall')).toBe('#101820');
    expect(el.style.getPropertyValue('--ane-shelf-foil')).toBe('#c0c0c0');
    el.removeAttribute('foil');
    expect(el.style.getPropertyValue('--ane-shelf-foil')).toBe('');
    expect(el.shadowRoot!.querySelector('.pl-name')!.textContent).toBe('Marginalia');
  });

  it('picks up books added later and keeps working after removal', () => {
    const errors = vi.spyOn(console, 'error');
    const el = shelf();
    const extra = document.createElement('article');
    extra.dataset.title = 'Notes on Snow';
    el.append(extra);
    expect(el.books).toHaveLength(4);
    vi.advanceTimersByTime(300);
    expect(errors).not.toHaveBeenCalled();
    el.remove();
    expect(getTickerStats().subscribers).toBe(0);
  });
});
