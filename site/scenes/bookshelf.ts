import '../../src/effects/bookshelf';
import type { BookshelfElement } from '../../src/effects/bookshelf';
import { timeline, type Scene } from '../shared/scene';

/** Fictional staff picks of a fictional bookshop (titles, authors and notes are all made up). */
export const BOOKS: Array<{
  title: string;
  author: string;
  color: string;
  style: 'cloth' | 'leather' | 'jacket' | 'paper';
  motif: string;
  width: number;
  height: number;
  picker: string;
  note: string;
  price: string;
}> = [
  { title: 'Kindling', author: 'Ada Novak', color: '#2f2b28', style: 'cloth', motif: 'rings', width: 26, height: 0.86, picker: 'Jo', note: 'Twelve stories that start small and catch. The last one kept me up.', price: '£12.99' },
  { title: 'The Lamplighter’s Almanac', author: 'Ines Varga', color: '#7a2430', style: 'cloth', motif: 'sun', width: 40, height: 1, picker: 'Ines', note: 'A year of small, lit windows. I finished it in one sitting and started again.', price: '£16.99' },
  { title: 'Small Hours', author: 'Theo Marchetti', color: '#d39b3c', style: 'jacket', motif: 'moon', width: 30, height: 0.9, picker: 'Sam', note: 'Night-shift Milan, a radio host and the callers who keep her company.', price: '£14.50' },
  { title: 'A Field Guide to Fog', author: 'Maren Lund', color: '#efe4cc', style: 'paper', motif: 'waves', width: 24, height: 0.84, picker: 'Maren', note: 'Part memoir, part weather report. Best read by a window.', price: '£10.99' },
  { title: 'Salt & Ember', author: 'Kofi Adebayo', color: '#1f4a3c', style: 'leather', motif: 'peaks', width: 46, height: 0.97, picker: 'Kofi', note: 'A cook’s journey along the coast in forty recipes and one long argument.', price: '£24.00' },
  { title: 'North of Quiet', author: 'Elise Moreau', color: '#23335c', style: 'cloth', motif: 'star', width: 34, height: 0.93, picker: 'Elise', note: 'Two sisters, a ferry timetable and the winter it stopped running.', price: '£15.99' },
  { title: 'Paper Boats', author: 'Lior Ben-Ami', color: '#2c6266', style: 'jacket', motif: 'waves', width: 28, height: 0.88, picker: 'Lior', note: 'Poems you can read aloud to anyone, including yourself.', price: '£9.99' },
  { title: 'Winter Orchard', author: 'Hana Okabe', color: '#57294a', style: 'cloth', motif: 'peaks', width: 36, height: 0.95, picker: 'Hana', note: 'Pruning, patience and an apple tree older than the house.', price: '£17.50' },
  { title: 'The Glass Harbour', author: 'Rémy Okafor', color: '#cdbf98', style: 'paper', motif: 'sun', width: 30, height: 0.9, picker: 'Rémy', note: 'A slow, beautiful mystery set in a town of lighthouse keepers.', price: '£13.99' },
  { title: 'Hearth', author: 'Saoirse Byrne', color: '#8e3f24', style: 'leather', motif: 'rings', width: 42, height: 0.99, picker: 'Saoirse', note: 'Essays on fires, kitchens and the people we cook for.', price: '£19.99' },
  { title: 'Notes on Snow', author: 'Mika Tanaka', color: '#3a5878', style: 'jacket', motif: 'star', width: 26, height: 0.85, picker: 'Mika', note: 'Short, cold, luminous. A field notebook from one long winter.', price: '£11.00' },
];

/** Light-DOM styles for the pages (the book content is ordinary markup in the page). */
export const BOOK_CSS = `
  .pick { display: flex; flex-direction: column; min-height: 100%; font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif; color: #2b2219; }
  .pick .kicker { margin: 0 0 9px; font: 700 9px/1.3 ui-sans-serif, system-ui, 'Segoe UI', sans-serif; letter-spacing: .16em; text-transform: uppercase; color: #9a4628; }
  .pick h3 { margin: 0; font-size: 19px; line-height: 1.08; font-weight: 600; letter-spacing: -.01em; }
  .pick .by { margin: 4px 0 10px; font-style: italic; font-size: 12.5px; color: #6b5a47; }
  .pick .note { margin: 0 0 12px; font-size: 13px; line-height: 1.45; }
  .pick .note::before { content: '“'; } .pick .note::after { content: '”'; }
  .pick .buy { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 10px; border-top: 1px solid rgb(43 34 25 / .18); }
  .pick .price { font: 650 13.5px/1 ui-sans-serif, system-ui, 'Segoe UI', sans-serif; }
  .pick button { font: 650 11.5px/1 ui-sans-serif, system-ui, 'Segoe UI', sans-serif; padding: 8px 11px; border-radius: 999px; border: 0; background: #2b2219; color: #f6eedb; cursor: pointer; white-space: nowrap; }
  .pick button[aria-pressed='true'] { background: #1f4a3c; }
`;

export const bookHTML = (): string =>
  BOOKS.map(
    (b) => `<article class="pick" data-title="${b.title}" data-author="${b.author}" data-color="${b.color}" data-style="${b.style}" data-motif="${b.motif}" data-width="${b.width}" data-height="${b.height}">
      <p class="kicker">Staff pick · ${b.picker}</p>
      <h3>${b.title}</h3>
      <p class="by">${b.author}</p>
      <p class="note">${b.note}</p>
      <div class="buy"><span class="price">${b.price}</span><button type="button" aria-pressed="false">Add to bag</button></div>
    </article>`,
  ).join('');

/** A bookshop's winter staff-picks hero (original copy). */
export const SHOP = `
  <style>
    .mg { position:absolute; inset:0; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#f3eadb;
      background: radial-gradient(90% 70% at 70% 0%, #2c3b33 0%, #17211c 60%, #101713 100%); overflow:hidden; }
    .mg nav { position:absolute; left:34px; right:34px; top:22px; display:flex; align-items:center; justify-content:space-between; font-size:12.5px; font-weight:600; z-index:2; }
    .mg .brand { font: italic 600 21px/1 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif; letter-spacing:-.01em; }
    .mg .links { display:flex; gap:22px; opacity:.72; }
    .mg .bag { padding:7px 12px; border-radius:999px; box-shadow: inset 0 0 0 1px rgba(243,234,219,.35); opacity:1; }
    .mg .toast { position:absolute; left:34px; bottom:26px; z-index:3; display:flex; align-items:center; gap:9px; padding:9px 14px 9px 10px; border-radius:999px; background:#f3eadb; color:#17211c; font-size:12px; font-weight:650; box-shadow: 0 10px 30px rgba(0,0,0,.35); opacity:0; }
    .mg .toast i { width:18px; height:18px; border-radius:50%; background:#1f4a3c; display:grid; place-items:center; }
    .mg .toast i::before { content:''; width:7px; height:4px; border-left:2px solid #f3eadb; border-bottom:2px solid #f3eadb; transform: translateY(-1px) rotate(-45deg); }
    .mg .copy { position:absolute; left:34px; top:96px; width:250px; z-index:2; }
    .mg .kick { font: 650 10.5px/1 ui-sans-serif, system-ui, sans-serif; letter-spacing:.22em; text-transform:uppercase; color:#e2bf6e; }
    .mg h1 { margin:14px 0 12px; font: 400 40px/1.02 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif; letter-spacing:-.02em; }
    .mg h1 em { color:#e2bf6e; }
    .mg p { margin:0; font-size:13px; line-height:1.5; opacity:.74; }
    .mg .cta { display:inline-flex; margin-top:18px; padding:10px 16px; border-radius:999px; background:#f3eadb; color:#17211c; font-size:12.5px; font-weight:700; }
    .mg ane-bookshelf { position:absolute; right:0; top:58px; bottom:0; width:520px; height:auto; background: transparent; }
    ${BOOK_CSS}
  </style>
  <div class="mg">
    <nav><span class="brand">Marginalia</span><span class="links"><span>New in</span><span>Staff picks</span><span>Events</span><span class="bag">Bag</span></span></nav>
    <div class="copy">
      <div class="kick">Staff picks · December</div>
      <h1>Books for <em>long</em> winter nights</h1>
      <p>Eleven books our booksellers keep pressing into people’s hands. Take one down.</p>
      <span class="cta">Browse the shop</span>
    </div>
    <ane-bookshelf label="Staff picks" plate="Marginalia" seed="4">${bookHTML()}</ane-bookshelf>
    <div class="toast" role="status"><i></i><span></span></div>
  </div>`;

/** Wires the demo pages: "Add to bag" toggles and updates the bag count. */
export function bindShop(root: ParentNode): void {
  const count = root.querySelector<HTMLElement>('.n');
  root.querySelectorAll<HTMLButtonElement>('.pick button').forEach((b) =>
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? 'In your bag ✓' : 'Add to bag';
      if (count) count.textContent = String(root.querySelectorAll('.pick button[aria-pressed="true"]').length);
    }),
  );
}

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  duration: 10000,
  poster: 3100,
  capture: { gifFps: 15, gifColors: 128, crf: 22 },
  play(stage) {
    stage.innerHTML = SHOP + CURSOR;
    bindShop(stage);
    const shelf = stage.querySelector<BookshelfElement>('ane-bookshelf')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const toast = stage.querySelector<HTMLElement>('.toast')!;
    const s = stage.getBoundingClientRect();
    const spines = (): HTMLElement[] => [...shelf.shadowRoot!.querySelectorAll<HTMLElement>('.spine')];
    let cx = 640;
    let cy = 470;
    let hovered: Element | null = null;
    // A scripted pointer: moves the drawn cursor and sends the events a real mouse would.
    const show = (x: number, y: number, on = true): void => {
      cx = x;
      cy = y;
      cursor.style.opacity = on ? '1' : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (!on) return;
      const init = { clientX: s.left + x, clientY: s.top + y, pointerId: 3, pointerType: 'mouse', bubbles: true, composed: true };
      shelf.dispatchEvent(new PointerEvent('pointermove', init));
      const under = shelf.shadowRoot!.elementFromPoint(s.left + x, s.top + y)?.closest('.spine') ?? null;
      if (under !== hovered) {
        hovered?.dispatchEvent(new PointerEvent('pointerleave', { ...init, bubbles: false, composed: false }));
        under?.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false, composed: false }));
        hovered = under;
      }
    };
    const at = (el: Element, fx = 0.5, fy = 0.45): [number, number] => {
      const r = el.getBoundingClientRect();
      return [r.left - s.left + r.width * fx, r.top - s.top + r.height * fy];
    };
    const glide = (t0: number, t1: number, to: () => [number, number], ease = true): Array<[number, () => void]> => {
      const out: Array<[number, () => void]> = [];
      let from: [number, number] | null = null;
      let goal: [number, number] | null = null;
      for (let t = t0; t <= t1; t += 33) {
        out.push([t, () => {
          from ??= [cx, cy];
          goal ??= to();
          const u = (t - t0) / (t1 - t0);
          const e = ease ? (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2) : u;
          show(from[0] + (goal[0] - from[0]) * e, from[1] + (goal[1] - from[1]) * e);
        }]);
      }
      return out;
    };
    const click = (el: Element): void => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1, clientX: s.left + cx, clientY: s.top + cy }));
    };
    const HEARTH = 9;
    return timeline([
      // Enter low on the left and run along the spines: each book nudges forward as the pointer passes.
      ...glide(300, 900, () => at(spines()[1]!, 0.5, 0.62)),
      ...glide(950, 2100, () => at(spines()[HEARTH]!, 0.5, 0.6), false),
      // Hook Hearth off the shelf: Notes on Snow tips into the gap.
      [2300, () => click(spines()[HEARTH]!)],
      ...glide(2500, 3400, () => [560, 360]),
      // Use the page: add it to the bag.
      ...glide(4000, 4700, () => at(stage.querySelectorAll('.pick button')[HEARTH]!, 0.5, 0.55)),
      [4850, () => {
        (stage.querySelectorAll<HTMLButtonElement>('.pick button')[HEARTH]!).click();
        toast.querySelector('span')!.textContent = 'Hearth is in your bag';
        toast.style.opacity = '1';
      }],
      ...glide(5300, 6000, () => at(shelf.shadowRoot!.querySelectorAll('.close')[HEARTH]!, 0.5, 0.5)),
      // Put it back: the neighbour is pushed upright as it slides home.
      [6200, () => {
        click(shelf.shadowRoot!.querySelectorAll('.close')[HEARTH]!);
        // The shelf hands focus back to the spine (right for keyboard users); a mouse visitor would not see a ring.
        (shelf.shadowRoot!.activeElement as HTMLElement | null)?.blur();
      }],
      [6900, () => (toast.style.opacity = '0')],
      ...glide(6600, 8200, () => [640, 470]),
      [8250, () => {
        show(cx, cy, false);
        shelf.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }));
        hovered = null;
        // Back to the first frame: the bag button is hidden inside the closed book again.
        const b = stage.querySelectorAll<HTMLButtonElement>('.pick button')[HEARTH]!;
        b.setAttribute('aria-pressed', 'false');
        b.textContent = 'Add to bag';
      }],
    ]);
  },
};

export default scene;
