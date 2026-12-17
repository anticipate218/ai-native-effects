import '../../src/effects/caustics';
import type { CausticsElement } from '../../src/effects/caustics';
import { timeline, type Scene } from '../shared/scene';

/** A summer landing hero for a fictional open-air pool (original copy). The pool panel is the effect. */
export const HERO = `
  <style>
    .lido { position:absolute; inset:0; background:#f3eee5; color:#10232e; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; overflow:hidden; }
    .lido nav { position:absolute; left:34px; right:34px; top:22px; display:flex; align-items:center; justify-content:space-between; font-size:12.5px; font-weight:600; }
    .lido .brand { display:flex; align-items:center; gap:9px; font: 600 16px/1 Georgia, 'Times New Roman', serif; letter-spacing:.005em; }
    .lido .brand svg { width:22px; height:22px; }
    .lido .links { display:flex; align-items:center; gap:22px; }
    .lido .links span { opacity:.7; }
    .lido .links .book { opacity:1; padding:8px 14px; border-radius:999px; background:#10232e; color:#f3eee5; }
    .lido .copy { position:absolute; left:36px; top:96px; width:330px; }
    .lido .kicker { font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.22em; color:#0f7f94; }
    .lido h1 { margin:16px 0 0; font: 400 50px/1 Georgia, 'Times New Roman', serif; letter-spacing:-.028em; }
    .lido h1 i { color:#0f7f94; }
    .lido p { margin:16px 0 0; font-size:13.5px; line-height:1.55; color:#3c4d55; max-width:300px; }
    .lido .row { display:flex; align-items:center; gap:16px; margin-top:24px; font-size:13px; font-weight:650; }
    .lido .b1 { padding:11px 18px; border-radius:999px; background:#ff7a59; color:#fff; box-shadow: 0 8px 20px -10px rgba(255,122,89,.9); }
    .lido .b1.on { background:#f2603b; }
    .lido .b2 { color:#10232e; border-bottom:1.5px solid rgba(16,35,46,.35); padding-bottom:2px; }
    .lido .facts { position:absolute; left:36px; bottom:30px; display:flex; gap:26px; }
    .lido .facts b { display:block; font: 400 22px/1 Georgia, 'Times New Roman', serif; }
    .lido .facts span { display:block; margin-top:5px; font:600 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; color:#5d6c72; }
    .lido .pool { position:absolute; left:392px; top:70px; width:378px; height:352px; border-radius:24px; box-shadow: 0 24px 50px -28px rgba(16,35,46,.55), 0 0 0 6px #e6dfd2; }
    .lido .chip { position:absolute; display:flex; align-items:center; gap:7px; padding:7px 11px; border-radius:999px; background:rgba(255,255,255,.72); backdrop-filter: blur(6px); font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.1em; color:#10232e; }
    .lido .chip i { width:7px; height:7px; border-radius:50%; background:#20b26b; box-shadow:0 0 0 3px rgba(32,178,107,.2); }
    .lido .c1 { left:16px; top:16px; }
    .lido .c2 { right:16px; bottom:16px; }
  </style>
  <div class="lido">
    <nav>
      <span class="brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="9.5" r="4"/><path d="M3 17c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2"/><path d="M3 20.5c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2"/></svg>Sunday Lido</span>
      <span class="links"><span>Swim</span><span>Café</span><span>Memberships</span><span class="book">Book a lane</span></span>
    </nav>
    <div class="copy">
      <div class="kicker">OPEN-AIR POOL · SINCE 1938</div>
      <h1>Slow days,<br><i>clear water.</i></h1>
      <p>A fifty-metre heated pool under the open sky, a café on the terrace and lanes from seven every morning.</p>
      <div class="row"><span class="b1">Book a swim</span><span class="b2">Opening hours</span></div>
    </div>
    <div class="facts">
      <div><b>26 °C</b><span>WATER</span></div>
      <div><b>50 m</b><span>EIGHT LANES</span></div>
      <div><b>07–21</b><span>DAILY</span></div>
    </div>
    <ane-caustics class="pool" seed="4" tile="22" lanes="2" ripple="1.4" speed="1.25" style="min-height:0">
      <span class="chip c1"><i></i>LANE 3 · FREE NOW</span>
      <span class="chip c2">WATER 26 °C</span>
    </ane-caustics>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  // The swell repeats every SWELL_PERIOD / speed = 10 s / 1.25 = 8 s, so the loop is seamless once the
  // splash (2.6 s) has settled (about 4 s later).
  duration: 8000,
  poster: 3000,
  capture: { gifFps: 10, gifColors: 48, gifDither: 'none', crf: 26 },
  play(stage) {
    stage.innerHTML = `${HERO}${CURSOR}`;
    const pool = stage.querySelector<CausticsElement>('ane-caustics')!;
    const cta = stage.querySelector<HTMLElement>('.b1')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const p = pool.getBoundingClientRect();
    // [time, x, y] in stage px: glide across the pool leaving a wake, splash, then go for the CTA.
    const way: Array<[number, number, number]> = [
      [600, 820, 400],
      [1100, 720, 352],
      [1700, 590, 300],
      [2300, 470, 236],
      [2550, 520, 200],
      [2750, 520, 200],
      [3900, 128, 318],
      [4600, 128, 318],
      [5500, -40, 470],
    ];
    const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const pos = (t: number): [number, number] => {
      if (t <= way[0]![0]) return [way[0]![1], way[0]![2]];
      for (let k = 1; k < way.length; k++) {
        const [t1, x1, y1] = way[k]!;
        const [t0, x0, y0] = way[k - 1]!;
        if (t <= t1) {
          // Through the pool the cursor glides at an even pace (a smooth wake); elsewhere it eases.
          const u = t0 >= 1100 && t1 <= 2300 ? (t - t0) / (t1 - t0) : ease((t - t0) / (t1 - t0));
          return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
        }
      }
      return [way.at(-1)![1], way.at(-1)![2]];
    };
    const inPool = (x: number, y: number): boolean => x > p.left - s.left && x < p.right - s.left && y > p.top - s.top && y < p.bottom - s.top;
    let wasIn = false;
    const step = (t: number) => () => {
      const [x, y] = pos(t);
      const on = t > 600 && t < 5500 && x < 800 && y < 450 && x > 0;
      cursor.style.opacity = on ? '1' : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const inside = inPool(x, y);
      if (inside) pool.dispatchEvent(new PointerEvent('pointermove', { clientX: s.left + x, clientY: s.top + y, pointerType: 'mouse', buttons: 0, bubbles: true }));
      else if (wasIn) pool.dispatchEvent(new PointerEvent('pointerleave'));
      wasIn = inside;
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 0; t <= 8000; t += 33) steps.push([t, step(t)]);
    const press = (): void => {
      pool.dispatchEvent(new PointerEvent('pointerdown', { clientX: s.left + 520, clientY: s.top + 200, pointerType: 'mouse', button: 0, buttons: 1, bubbles: true }));
    };
    return timeline([
      ...steps,
      [2600, press],
      [4150, () => cta.classList.add('on')],
      [4750, () => cta.classList.remove('on')],
    ]);
  },
};

export default scene;
