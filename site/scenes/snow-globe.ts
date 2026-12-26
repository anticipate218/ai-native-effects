import '../../src/effects/snow-globe';
import type { SnowGlobeElement } from '../../src/effects/snow-globe';
import { createRandom } from '../../src/core/math';
import { timeline, type Scene } from '../shared/scene';

/** Out-of-focus shop lights behind the table, placed once. */
function bokeh(): string {
  const rnd = createRandom(23);
  const tones = ['255,190,108', '255,214,150', '150,186,255', '255,150,120'];
  let out = '';
  for (let i = 0; i < 34; i++) {
    const x = 300 + rnd() * 520;
    const y = rnd() * 300;
    const r = 5 + rnd() * rnd() * 26;
    const a = 0.07 + rnd() * 0.2 * (1 - r / 40);
    out += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="rgb(${tones[i % tones.length]})" opacity="${a.toFixed(2)}"/>`;
  }
  return out;
}

/** A gift-shop hero for a fictional maker (original copy). */
export const HERO = `
  <style>
    .shop { position:absolute; inset:0; overflow:hidden; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#f6efe3;
      background: radial-gradient(56% 74% at 74% 44%, #2b3358 0%, #1a1f3a 46%, #0c0f1f 100%); }
    .shop svg.bokeh { position:absolute; inset:0; filter:blur(2.5px); }
    .shop .table { position:absolute; left:0; right:0; top:388px; bottom:0; background:linear-gradient(#4a2c1f 0%, #2a1812 34%, #140b09 100%); box-shadow:0 -1px 0 rgba(255,206,150,.34), 0 -18px 30px rgba(6,6,14,.45); }
    .shop .table::after { content:''; position:absolute; left:430px; width:320px; top:4px; height:52px; border-radius:50%; background:radial-gradient(closest-side, rgba(255,180,100,.24), transparent); }
    .shop nav { position:absolute; left:40px; top:24px; width:350px; display:flex; align-items:center; gap:18px; white-space:nowrap; font-size:12px; font-weight:600; color:rgba(246,239,227,.66); }
    .shop nav .brand { font: 600 17px/1 Georgia, 'Times New Roman', serif; color:#f6efe3; margin-right:auto; }
    .shop nav .brand i { color:#ffc57e; }
    .shop .copy { position:absolute; left:40px; top:96px; width:350px; }
    .shop .kicker { font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.3em; color:#ffc57e; }
    .shop h1 { margin:16px 0 0; font: 400 50px/1.02 Georgia, 'Times New Roman', serif; letter-spacing:-.022em; }
    .shop h1 i { color:#ffd29a; }
    .shop p { margin:16px 0 0; width:300px; font-size:13.5px; line-height:1.6; color:rgba(246,239,227,.68); }
    .shop .cta { display:flex; align-items:center; gap:16px; margin-top:26px; }
    .shop .btn { padding:12px 20px; border-radius:999px; background:#ffc57e; color:#231405; font-size:13px; font-weight:700; box-shadow:0 12px 30px -12px rgba(255,190,110,.8); }
    .shop .price { font-size:12px; color:rgba(246,239,227,.6); }
    .shop .price b { display:block; margin-bottom:2px; font: 400 17px/1.2 Georgia, serif; color:#f6efe3; }
    .shop .hint { position:absolute; right:26px; top:26px; font:700 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.26em; color:rgba(246,239,227,.5); }
    .shop ane-snow-globe { position:absolute; left:398px; top:14px; width:380px; height:432px; aspect-ratio:auto; }
  </style>
  <div class="shop">
    <svg class="bokeh" viewBox="0 0 800 450" width="800" height="450" aria-hidden="true">${bokeh()}</svg>
    <div class="table"></div>
    <nav><span class="brand">Hollow<i>pine</i> &amp; Co.</span><span>Globes</span><span>Workshop</span><span>Visit</span></nav>
    <div class="copy">
      <div class="kicker">THE WINTER SHELF</div>
      <h1>Winter you<br><i>can hold.</i></h1>
      <p>Hand-poured glass on turned walnut, with your own words cut into brass. Give one a shake.</p>
      <div class="cta"><span class="btn">Choose a globe</span><span class="price"><b>from $48</b>engraving free</span></div>
    </div>
    <div class="hint">GIVE IT A SHAKE</div>
    <ane-snow-globe plate="Winter 2026" intro="false" seed="5" flakes="1000" settle="6.2"></ane-snow-globe>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  // Every flake is back in its place by the end and the drifting ones repeat every 12 s.
  duration: 12000,
  poster: 4700,
  capture: { gifFps: 10, gifColors: 72, gifDither: 'bayer:bayer_scale=5', crf: 25 },
  play(stage) {
    stage.innerHTML = `${HERO}${CURSOR}`;
    const globe = stage.querySelector<SnowGlobeElement>('ane-snow-globe')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const send = (type: string, x: number, y: number, buttons = 0): void => {
      globe.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerId: 1, pointerType: 'mouse', button: 0, buttons, bubbles: true }));
    };

    // Where the hand grabs the glass, and the path it follows.
    const gx = 604;
    const gy = 236;
    const ease = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
    const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
    const hand = (t: number): [number, number] => {
      if (t < 1900) {
        const u = ease(Math.max(0, (t - 900) / 1000));
        return [lerp(770, gx, u), lerp(452, gy, u)];
      }
      if (t < 2100) return [gx, gy];
      if (t < 2450) {
        const u = ease((t - 2100) / 350);
        return [gx, lerp(gy, gy - 52, u)];
      }
      if (t < 4150) {
        // Brisk strokes that swell and die away.
        const k = (t - 2450) / 1000;
        const swell = Math.min(1, k * 3, (4150 - t) / 300);
        return [gx + Math.sin(k * Math.PI * 2 * 2.6) * 56 * swell, gy - 52 + Math.sin(k * Math.PI * 2 * 5.2) * 17 * swell];
      }
      if (t < 4550) {
        const u = ease((t - 4150) / 400);
        return [gx, lerp(gy - 52, gy, u)];
      }
      if (t < 4900) return [gx, gy];
      const u = ease(Math.min(1, (t - 4900) / 900));
      return [lerp(gx, 776, u), lerp(gy, 440, u)];
    };

    let pressed = false;
    const frame = (t: number) => (): void => {
      const [x, y] = hand(t);
      const seen = t >= 900 && t <= 5700;
      cursor.style.opacity = seen ? String(Math.min(1, (t - 900) / 250, (5700 - t) / 300)) : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
      if (pressed) send('pointermove', x, y, 1);
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 900; t <= 5760; t += 16) steps.push([t, frame(t)]);
    return timeline([
      ...steps,
      [2000, () => {
        pressed = true;
        send('pointerdown', gx, gy, 1);
      }],
      [4620, () => {
        pressed = false;
        send('pointerup', gx, gy);
      }],
    ]);
  },
};

export default scene;
