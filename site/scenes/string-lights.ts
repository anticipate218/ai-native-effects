import '../../src/effects/string-lights';
import type { StringLightsElement } from '../../src/effects/string-lights';
import { timeline, type Scene } from '../shared/scene';

/** A winter night-market hero for a fictional harbour market (original copy). The lights are the background. */
export const HERO = `
  <style>
    .yard { position:absolute; inset:0; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#f6ecdb; overflow:hidden; }
    .yard ane-string-lights { position:absolute; inset:0; min-height:0; }
    .yard nav { position:absolute; left:34px; right:30px; top:22px; display:flex; align-items:center; justify-content:space-between; font-size:12.5px; font-weight:600; }
    .yard .brand { display:flex; align-items:center; gap:9px; font: 600 16px/1 Georgia, 'Times New Roman', serif; letter-spacing:.01em; }
    .yard .brand svg { width:20px; height:20px; }
    .yard .links { display:flex; align-items:center; gap:22px; }
    .yard .links span { opacity:.72; }
    .yard .switch { display:flex; align-items:center; gap:9px; padding:5px 6px 5px 12px; border-radius:999px; background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.12); font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; opacity:1 !important; }
    .yard .knob { position:relative; width:30px; height:18px; border-radius:999px; background:#ffb35c; box-shadow: 0 0 12px rgba(255,179,92,.55); }
    .yard .knob::after { content:''; position:absolute; top:2px; left:14px; width:14px; height:14px; border-radius:50%; background:#fff8ec; }
    .yard .switch.off .knob { background:#3a3442; box-shadow:none; }
    .yard .switch.off .knob::after { left:2px; background:#b9b2c4; }
    .yard .copy { position:absolute; left:38px; top:196px; width:440px; }
    .yard .kicker { font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.24em; color:#ffc988; }
    .yard h1 { margin:14px 0 0; font: 400 50px/0.98 Georgia, 'Times New Roman', serif; letter-spacing:-.025em; color:#fbf3e4; }
    .yard h1 i { color:#ffc27a; }
    .yard p { margin:16px 0 0; font-size:13.5px; line-height:1.55; color:rgba(246,236,219,.72); max-width:360px; }
    .yard .row { display:flex; align-items:center; gap:18px; margin-top:20px; font-size:13px; font-weight:650; }
    .yard .b1 { padding:11px 18px; border-radius:999px; background:#ffb35c; color:#1a1208; box-shadow: 0 10px 26px -10px rgba(255,179,92,.8); }
    .yard .b2 { color:#f6ecdb; border-bottom:1.5px solid rgba(246,236,219,.35); padding-bottom:2px; }
    .yard .facts { position:absolute; right:34px; bottom:30px; display:flex; gap:28px; text-align:right; }
    .yard .facts b { display:block; font: 400 21px/1 Georgia, 'Times New Roman', serif; color:#fbf3e4; }
    .yard .facts span { display:block; margin-top:6px; font:600 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; color:rgba(246,236,219,.55); }
  </style>
  <div class="yard">
    <ane-string-lights seed="5" speed="1.2">
      <nav>
        <span class="brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 5c5 4 15 4 20 0"/><path d="M9 7.2v2.3M15 7.2v2.3"/><circle cx="9" cy="12.2" r="2.4" fill="#ffb35c" stroke="none"/><circle cx="15" cy="12.2" r="2.4" fill="#ffb35c" stroke="none"/></svg>Lamplight Yard</span>
        <span class="links"><span>Stalls</span><span>Music</span><span>Visit</span><span class="switch">LIGHTS <span class="knob"></span></span></span>
      </nav>
      <div class="copy">
        <div class="kicker">WINTER NIGHT MARKET · PIER 4</div>
        <h1>Meet me under<br><i>the lights.</i></h1>
        <p>Forty stalls, mulled cider and a brass band at eight.</p>
        <div class="row"><span class="b1">Plan your evening</span><span class="b2">See the stalls</span></div>
      </div>
      <div class="facts">
        <div><b>17–23</b><span>FRI · SAT</span></div>
        <div><b>42</b><span>STALLS</span></div>
        <div><b>4 Jan</b><span>LAST NIGHT</span></div>
      </div>
    </ane-string-lights>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  // speed 1.2: the breeze and the light patterns repeat every 12 s / 1.2 = 10 s, the length of the loop.
  duration: 10000,
  poster: 6500,
  capture: { gifFps: 12, gifColors: 64, gifDither: 'bayer:bayer_scale=5', crf: 24 },
  play(stage) {
    stage.innerHTML = `${HERO}${CURSOR}`;
    const lights = stage.querySelector<StringLightsElement>('ane-string-lights')!;
    const toggle = stage.querySelector<HTMLElement>('.switch')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const send = (type: string, x: number, y: number, buttons = 0): void => {
      lights.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerType: 'mouse', button: 0, buttons, bubbles: true }));
    };
    // The cursor follows segments added as the scene runs (the grab aims at wherever the bulb hangs then).
    type Seg = { t0: number; t1: number; x0: number; y0: number; x1: number; y1: number; linear?: boolean };
    const segs: Seg[] = [];
    const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const swag = (x: number): number => 178 - (x - 380) ** 2 / 1750;
    let pos: [number, number] = [-30, 230];
    let pressed = false;
    let grab: [number, number] = [0, 0];
    const go = (t0: number, t1: number, x1: number, y1: number, linear = false): void => {
      segs.push({ t0, t1, x0: pos[0], y0: pos[1], x1, y1, linear });
      pos = [x1, y1];
    };
    const where = (t: number): [number, number] | null => {
      for (const g of segs) {
        if (t < g.t0 || t > g.t1) continue;
        const u = (t - g.t0) / (g.t1 - g.t0);
        const e = g.linear ? u : ease(u);
        return [g.x0 + (g.x1 - g.x0) * e, g.y0 + (g.y1 - g.y0) * e];
      }
      return null;
    };
    let last: [number, number] | null = null;
    const frame = (t: number) => (): void => {
      const p = t >= 200 && t <= 1400 ? ([30 + ((t - 200) / 1200) * 570, swag(30 + ((t - 200) / 1200) * 570) - 4] as [number, number]) : where(t) ?? last;
      if (!p) return;
      const visible = t >= 200 && t <= 6000;
      cursor.style.opacity = visible ? '1' : '0';
      cursor.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) scale(${pressed ? 0.88 : 1})`;
      if (visible && (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.2)) send('pointermove', p[0], p[1], pressed ? 1 : 0);
      last = p;
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 0; t <= 7400; t += 33) steps.push([t, frame(t)]);
    const flip = (on: boolean): void => {
      toggle.classList.toggle('off', !on);
      if (on) lights.switchOn();
      else lights.switchOff();
    };
    return timeline([
      ...steps,
      [1401, () => {
        // Aim at the near bulb hanging closest to x = 440 (where the swag has slack) and pull it down.
        pos = [600, swag(600) - 4];
        const bulb = lights.bulbs.filter((b) => b.z === 0).sort((a, b) => Math.abs(a.x - 440) - Math.abs(b.x - 440))[0]!;
        go(1402, 1740, bulb.x + 2, bulb.y + 2);
        go(2560, 3350, 752, 38);
        go(3700, 4800, 742, 44);
        // Leave over the top edge, clear of the strings, so they are still again when the loop restarts.
        go(5200, 6000, 830, -40);
      }],
      [1745, () => {
        // Re-aim at the bulb where it hangs now (it may still be swinging from the sweep), then pull it down.
        const [cx, cy] = last ?? [0, 0];
        const near = lights.bulbs.filter((b) => b.z === 0).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0]!;
        grab = [near.x + 1, near.y];
        segs.splice(1, 0, { t0: 1746, t1: 1795, x0: cx, y0: cy, x1: grab[0], y1: grab[1] });
        segs.splice(2, 0, { t0: 1820, t1: 2420, x0: grab[0], y0: grab[1], x1: grab[0] + 8, y1: grab[1] + 26 });
        segs[3]!.x0 = grab[0] + 8;
        segs[3]!.y0 = grab[1] + 26;
      }],
      [1800, () => ((pressed = true), send('pointerdown', grab[0], grab[1], 1))],
      [2440, () => ((pressed = false), send('pointerup', grab[0] + 8, grab[1] + 26))],
      [3450, () => (pressed = true)],
      [3550, () => ((pressed = false), flip(false))],
      [3650, () => lights.setAttribute('focus', '1')],
      [4800, () => (pressed = true)],
      [4900, () => ((pressed = false), flip(true))],
      [6600, () => lights.setAttribute('focus', '0')],
    ]);
  },
};

export default scene;
