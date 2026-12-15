import '../../src/effects/fog-glass';
import type { FogGlassElement } from '../../src/effects/fog-glass';
import { timeline, type Scene } from '../shared/scene';

/** A winter landing hero for a fictional harbour hotel (original copy). */
export const HERO = `
  <style>
    .fg { position:absolute; inset:0; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#f4f1ec; }
    .fg::before { content:''; position:absolute; inset:0; z-index:-1; pointer-events:none;
      background: linear-gradient(90deg, rgba(4,6,14,.62) 0%, rgba(4,6,14,.38) 38%, rgba(4,6,14,0) 62%); }
    .fg nav { position:absolute; left:36px; right:36px; top:24px; display:flex; align-items:center; justify-content:space-between; font-size:13px; font-weight:560; }
    .fg .brand { display:flex; align-items:center; gap:10px; font: 500 17px/1 Georgia, 'Times New Roman', serif; letter-spacing:.01em; }
    .fg .brand svg { width:22px; height:22px; }
    .fg .links { display:flex; align-items:center; gap:24px; }
    .fg .links span { opacity:.78; }
    .fg .links .book { opacity:1; padding:8px 14px; border-radius:999px; background:rgba(244,241,236,.12); box-shadow: inset 0 0 0 1px rgba(244,241,236,.28); }
    .fg .copy { position:absolute; left:40px; top:112px; width:410px; }
    .fg .kicker { font:600 10.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.22em; color:#ffcf8a; }
    .fg h1 { margin:16px 0 0; font: 400 56px/0.98 Georgia, 'Times New Roman', serif; letter-spacing:-.025em; text-shadow: 0 2px 24px rgba(0,0,0,.35); }
    .fg h1 i { font-style: italic; color:#ffe2b8; }
    .fg p { margin:18px 0 0; font-size:14.5px; line-height:1.55; opacity:.82; max-width:330px; }
    .fg .row { display:flex; gap:10px; margin-top:24px; font-size:13.5px; font-weight:640; }
    .fg .b1 { padding:11px 18px; border-radius:999px; background:#f4f1ec; color:#14110e; }
    .fg .b1.on { background:#ffcf8a; }
    .fg .b2 { padding:11px 16px; border-radius:999px; box-shadow: inset 0 0 0 1.5px rgba(244,241,236,.55); }
    .fg .mono { font:600 10.5px/1.5 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.1em; }
    .fg .weather { position:absolute; right:36px; top:78px; text-align:right; opacity:.8; }
    .fg .hint { position:absolute; left:40px; bottom:28px; display:flex; align-items:center; gap:9px; opacity:.72; }
    .fg .hint i { width:22px; height:1px; background:currentColor; }
  </style>
  <div class="fg">
    <nav>
      <span class="brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M3 20V9l9-6 9 6v11"/><path d="M8 20v-6h8v6"/><path d="M3 20h18"/></svg>Kestrel House</span>
      <span class="links"><span>Rooms</span><span>Dining</span><span>Journal</span><span class="book">Book a stay</span></span>
    </nav>
    <div class="copy">
      <div class="kicker">WINTER STAYS · 2026–27</div>
      <h1>Cold outside.<br><i>Warm in here.</i></h1>
      <p>Fifty quiet rooms above the harbour, a fire in the lounge and hot cider until late.</p>
      <div class="row"><span class="b1">Book a window seat</span><span class="b2">See rooms</span></div>
    </div>
    <div class="weather mono">−4 °C · LIGHT SNOW<br>HARBOUR VIEW, ROOM 304</div>
    <div class="hint mono"><i></i>WIPE THE GLASS</div>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  duration: 10000,
  poster: 5200,
  capture: { gifFps: 12, gifColors: 64, gifDither: 'bayer:bayer_scale=4', crf: 26 },
  play(stage) {
    stage.innerHTML = `<ane-fog-glass class="bg" seed="5" style="position:absolute;inset:0;min-height:0">${HERO}</ane-fog-glass>${CURSOR}`;
    const glass = stage.querySelector<FogGlassElement>('ane-fog-glass.bg')!;
    const cta = stage.querySelector<HTMLElement>('.b1')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    // [time, x, y]: wipe a band across the street lights, write over it, then press the CTA.
    const way: Array<[number, number, number]> = [
      [500, 820, 390],
      [1100, 700, 345],
      [1500, 520, 372],
      [1900, 610, 405],
      [2300, 760, 372],
      [2700, 640, 250],
      [2950, 532, 178],
      [4000, 700, 172],
      [4500, 690, 230],
      [6600, 150, 337],
      [7300, 150, 337],
      [8200, 330, 470],
    ];
    const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const pos = (t: number): [number, number] => {
      if (t <= way[0]![0]) return [way[0]![1], way[0]![2]];
      for (let k = 1; k < way.length; k++) {
        const [t1, x1, y1] = way[k]!;
        const [t0, x0, y0] = way[k - 1]!;
        if (t <= t1) {
          const u = t0 >= 2950 && t1 <= 4000 ? (t - t0) / (t1 - t0) : ease((t - t0) / (t1 - t0));
          // While writing, the fingertip bobs with the letters.
          const bob = t0 === 2950 ? Math.sin(u * Math.PI * 10) * 9 : 0;
          return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + bob];
        }
      }
      return [way.at(-1)![1], way.at(-1)![2]];
    };
    const at = (x: number, y: number, type: string): void => {
      glass.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerType: 'mouse', buttons: 0, bubbles: true }));
    };
    const step = (t: number) => () => {
      const [x, y] = pos(t);
      const on = t > 500 && t < 8200 && x < 800 && y < 450;
      cursor.style.opacity = on ? '1' : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      // Only the street wipe uses the pointer; the writing and the walk to the CTA don't touch the glass.
      if (t > 900 && t < 2400) at(x, y, 'pointermove');
      else if (t >= 2400 && t < 2450) glass.dispatchEvent(new PointerEvent('pointerleave'));
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 0; t <= 10000; t += 33) steps.push([t, step(t)]);
    return timeline([
      ...steps,
      [2950, () => void glass.write('hello', { x: 616, y: 176, size: 92, duration: 1050 })],
      [7000, () => cta.classList.add('on')],
      [7050, () => void glass.defog(1500)],
      [8000, () => cta.classList.remove('on')],
      [8800, () => void glass.fogUp(1000)],
    ]);
  },
};

export default scene;
