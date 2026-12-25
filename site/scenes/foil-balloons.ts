import '../../src/effects/foil-balloons';
import type { FoilBalloonsElement } from '../../src/effects/foil-balloons';
import { createRandom } from '../../src/core/math';
import { timeline, type Scene } from '../shared/scene';

/** Paper confetti scattered once, deterministically. */
function confetti(): string {
  const rnd = createRandom(41);
  const colors = ['#f3c566', '#ff7a93', '#8fd3ff', '#f6efe2', '#c9a0ff'];
  let out = '';
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 800;
    const y = rnd() * 450;
    // Keep the middle of the stage calm for the balloons and the copy.
    if (x > 110 && x < 690 && y > 60 && y < 420) continue;
    const w = 3 + rnd() * 5;
    out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${(w * 0.45).toFixed(1)}" rx="0.8" fill="${colors[i % colors.length]}" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}" transform="rotate(${(rnd() * 180).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
  }
  return out;
}

/** A New Year's Eve hero for a fictional rooftop (original copy). */
export const HERO = `
  <style>
    .nye { position:absolute; inset:0; overflow:hidden; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#f7efe3;
      background: radial-gradient(120% 90% at 50% 18%, #3a2052 0%, #201232 45%, #0d0818 100%); }
    .nye svg.confetti { position:absolute; inset:0; }
    .nye nav { position:absolute; left:32px; right:30px; top:20px; display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:600; z-index:1; }
    .nye .brand { font: 600 16px/1 Georgia, 'Times New Roman', serif; letter-spacing:.02em; }
    .nye .brand i { color:#f3c566; }
    .nye .links { display:flex; gap:22px; align-items:center; }
    .nye .links span { opacity:.7; }
    .nye .kicker { position:absolute; left:0; right:0; top:58px; text-align:center; font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.34em; color:#e9c98a; }
    .nye ane-foil-balloons { position:absolute; left:0; top:60px; width:800px; height:314px; aspect-ratio:auto; }
    .nye .foot { position:absolute; left:32px; right:30px; bottom:24px; display:flex; align-items:flex-end; justify-content:space-between; }
    .nye h1 { margin:0; font: 400 27px/1.1 Georgia, 'Times New Roman', serif; letter-spacing:-.01em; }
    .nye h1 i { color:#f3c566; }
    .nye p { margin:7px 0 0; font-size:12px; color:rgba(247,239,227,.62); }
    .nye .cta { display:flex; align-items:center; gap:18px; }
    .nye .count { text-align:right; font: 400 22px/1 Georgia, 'Times New Roman', serif; font-variant-numeric: tabular-nums; }
    .nye .count span { display:block; margin-top:6px; font:600 9px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.2em; color:rgba(247,239,227,.55); }
    .nye .btn { padding:11px 18px; border-radius:999px; background:#f3c566; color:#22150a; font-size:12.5px; font-weight:700; box-shadow:0 10px 28px -12px rgba(243,197,102,.85); }
  </style>
  <div class="nye">
    <svg class="confetti" viewBox="0 0 800 450" width="800" height="450" aria-hidden="true">${confetti()}</svg>
    <nav>
      <span class="brand">Night<i>jar</i> Rooftop</span>
      <span class="links"><span>Menu</span><span>Music</span><span>Find us</span></span>
    </nav>
    <div class="kicker">NEW YEAR'S EVE · DOORS 9 PM</div>
    <ane-foil-balloons text="2027" inflate="0" seed="3" float="0.6" ambient="#3b2150" ribbon="#e8c37a"></ane-foil-balloons>
    <div class="foot">
      <div><h1>Ring it in <i>upstairs.</i></h1><p>Live band, midnight toast, the whole skyline.</p></div>
      <div class="cta"><div class="count">6 days<span>TO MIDNIGHT</span></div><span class="btn">Book a table</span></div>
    </div>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  // The balloons start and end flat (empty film does not drift) and the light settles back after the
  // pointer leaves, so the loop is seamless.
  duration: 9000,
  poster: 2100,
  capture: { gifFps: 10, gifColors: 64, gifDither: 'bayer:bayer_scale=5', crf: 26 },
  play(stage) {
    stage.innerHTML = `${HERO}${CURSOR}`;
    const balloons = stage.querySelector<FoilBalloonsElement>('ane-foil-balloons')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const send = (type: string, x: number, y: number, buttons = 0): void => {
      balloons.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerId: 1, pointerType: 'mouse', button: 0, buttons, bubbles: true }));
    };
    type Seg = { t0: number; t1: number; x0: number; y0: number; x1: number; y1: number };
    const segs: Seg[] = [];
    let pos: [number, number] = [830, 420];
    const go = (t0: number, t1: number, x1: number, y1: number): void => {
      segs.push({ t0, t1, x0: pos[0], y0: pos[1], x1, y1 });
      pos = [x1, y1];
    };
    const ease = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
    let pressed = false;
    let last: [number, number] | null = null;
    const frame = (t: number) => (): void => {
      let p = last;
      for (const g of segs) {
        if (t < g.t0 || t > g.t1) continue;
        const u = ease((t - g.t0) / (g.t1 - g.t0));
        p = [g.x0 + (g.x1 - g.x0) * u, g.y0 + (g.y1 - g.y0) * u];
      }
      if (!p) return;
      const visible = t >= 2200 && t <= 6900;
      cursor.style.opacity = visible ? '1' : '0';
      cursor.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) scale(${pressed ? 0.88 : 1})`;
      if (visible && (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.2)) send('pointermove', p[0], p[1], pressed ? 1 : 0);
      last = p;
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 2150; t <= 7000; t += 33) steps.push([t, frame(t)]);
    const center = (i: number): [number, number] => {
      const b = balloons.balloons[i]!;
      return [balloons.offsetLeft + b.x, balloons.offsetTop + b.y];
    };
    /** A point on the right-hand stroke of the "0" (its middle is a hole). */
    const onZero = (): [number, number] => {
      const b = balloons.balloons[1]!;
      const [x, y] = center(1);
      return [x + (b.width / 83) * 27, y - (b.width / 83) * 12];
    };
    return timeline([
      [300, () => balloons.inflate()],
      [2149, () => {
        const [zx, zy] = onZero();
        go(2200, 3000, 150, 190);
        go(3000, 3800, zx, zy);
        go(4200, 4800, 640, 210);
      }],
      ...steps,
      [3900, () => {
        const [zx, zy] = onZero();
        send('pointerdown', zx, zy, 1);
        pressed = true;
      }],
      [4000, () => {
        const [zx, zy] = onZero();
        pressed = false;
        send('pointerup', zx, zy);
      }],
      [4850, () => {
        const seven = center(3);
        go(4860, 5150, seven[0] + 6, seven[1]);
        go(5350, 6000, seven[0] + 70, seven[1] + 45);
        go(6200, 6900, 860, 250);
      }],
      [5200, () => {
        const seven = center(3);
        pressed = true;
        send('pointerdown', seven[0] + 6, seven[1], 1);
      }],
      [6100, () => {
        pressed = false;
        send('pointerup', last![0], last![1]);
      }],
      [6950, () => send('pointerleave', 860, 250)],
      [7300, () => balloons.deflate()],
    ]);
  },
};

export default scene;
