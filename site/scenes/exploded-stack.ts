import '../../src/effects/exploded-stack';
import type { ExplodedStackElement } from '../../src/effects/exploded-stack';
import { timeline, type Scene } from '../shared/scene';

/**
 * A fictional analytics dashboard ("Stratum") built as four layers: app shell, chart, metric tiles and an
 * overlay with a toast and a teammate's cursor. Every layer is the full 420 × 272 box; the upper ones are
 * transparent except for their own pieces, so together they read as one UI. Pure CSS and SVG, no assets.
 */
export const DASHBOARD_CSS = `
  .sx { font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color: #e9ecff; }
  .sx .ly { pointer-events: none; }
  .sx .ly > * { pointer-events: auto; }
  .sx .shell { border-radius: 16px; overflow: hidden; background: linear-gradient(180deg, #171c38, #0e1124 70%);
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.09), 0 28px 60px -12px rgba(0,0,0,.6); }
  .sx .bar { position:absolute; left:0; right:0; top:0; height:30px; display:flex; align-items:center; gap:6px; padding:0 12px;
    background: rgba(255,255,255,.035); box-shadow: inset 0 -1px 0 rgba(255,255,255,.06); }
  .sx .bar i { width:8px; height:8px; border-radius:50%; background:#3a3f63; }
  .sx .bar i:first-child { background:#ff6b8b; } .sx .bar i:nth-child(2) { background:#ffc861; } .sx .bar i:nth-child(3) { background:#5be3a4; }
  .sx .url { margin-left:12px; padding:3px 10px; border-radius:6px; background: rgba(255,255,255,.05); font: 500 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; color:#8d93bd; letter-spacing:.02em; }
  .sx .side { position:absolute; left:0; top:30px; bottom:0; width:46px; display:flex; flex-direction:column; align-items:center; gap:12px; padding-top:14px;
    box-shadow: inset -1px 0 0 rgba(255,255,255,.06); }
  .sx .side b { width:20px; height:20px; border-radius:7px; background: conic-gradient(from 200deg, #8b7bff, #5ef2ff, #8b7bff); margin-bottom:6px; }
  .sx .side i { width:16px; height:16px; border-radius:5px; background: rgba(255,255,255,.08); }
  .sx .side i.on { background: rgba(139,123,255,.45); box-shadow: 0 0 0 1px rgba(170,158,255,.6); }
  .sx .grid { position:absolute; left:46px; right:0; top:30px; bottom:0;
    background: radial-gradient(circle, rgba(160,170,255,.13) 0 1px, transparent 1.4px) 0 0 / 16px 16px; }
  .sx .card { position:absolute; border-radius:12px; background: linear-gradient(180deg, rgba(34,40,78,.96), rgba(22,26,54,.96));
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), 0 10px 26px -8px rgba(0,0,0,.55); }
  .sx .chart { left:58px; right:12px; top:98px; bottom:12px; padding:12px 14px 0; }
  .sx .chart header { display:flex; align-items:baseline; justify-content:space-between; font-size:11px; }
  .sx .chart header b { font-size:12px; font-weight:650; }
  .sx .chart header span { color:#8d93bd; font-size:9.5px; }
  .sx .chart svg { position:absolute; left:0; right:0; bottom:0; width:100%; height:118px; }
  .sx .tiles { position:absolute; left:58px; right:12px; top:42px; height:46px; display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; }
  .sx .tile { position:relative; border-radius:10px; padding:8px 10px; background: linear-gradient(180deg, rgba(42,48,92,.97), rgba(28,32,66,.97));
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.09), 0 8px 18px -6px rgba(0,0,0,.55); }
  .sx .tile small { display:block; font-size:8.5px; font-weight:600; letter-spacing:.08em; text-transform:uppercase; color:#8d93bd; }
  .sx .tile b { display:block; margin-top:3px; font-size:15px; font-weight:700; letter-spacing:-.01em; }
  .sx .tile em { position:absolute; right:9px; top:9px; font-style:normal; font-size:9px; font-weight:700; color:#5be3a4; }
  .sx .tile em.down { color:#ff8aa5; }
  .sx .toast { position:absolute; right:22px; top:110px; display:flex; align-items:center; gap:8px; padding:8px 12px 8px 8px; border-radius:11px;
    background: rgba(246,247,255,.97); color:#191c33; font-size:10.5px; box-shadow: 0 14px 30px -8px rgba(0,0,0,.6); }
  .sx .toast i { width:22px; height:22px; border-radius:7px; display:grid; place-items:center; font: 800 8.5px/1 ui-sans-serif, system-ui, sans-serif; font-style:normal;
    color:#fff; background: linear-gradient(135deg, #8b7bff, #4fb6ff); }
  .sx .toast b { font-weight:700; }
  .sx .tip { position:absolute; left:262px; top:170px; padding:5px 8px; border-radius:7px; background:#0b0e22; box-shadow: inset 0 0 0 1px rgba(94,242,255,.45);
    font-size:9.5px; color:#c8f8ff; white-space:nowrap; }
  .sx .tip b { color:#fff; margin-right:4px; }
  .sx .dot { position:absolute; left:296px; top:199px; width:9px; height:9px; margin:-4.5px; border-radius:50%; background:#5ef2ff; box-shadow: 0 0 0 4px rgba(94,242,255,.22), 0 0 14px #5ef2ff; }
  .sx .peer { position:absolute; left:140px; top:196px; display:flex; align-items:flex-start; gap:2px; }
  .sx .peer span { margin-top:12px; padding:2px 7px; border-radius:6px 6px 6px 2px; background:#ff6b8b; color:#fff; font-size:9px; font-weight:700; }
`;

const CHART = `<svg viewBox="0 0 350 118" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="sx-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ef2ff" stop-opacity=".42"/><stop offset="1" stop-color="#8b7bff" stop-opacity="0"/></linearGradient></defs>
  <g stroke="rgba(160,170,255,.1)" stroke-width="1"><line x1="0" y1="30" x2="350" y2="30"/><line x1="0" y1="62" x2="350" y2="62"/><line x1="0" y1="94" x2="350" y2="94"/></g>
  <path d="M0 96 C 26 92 40 78 64 80 S 104 92 128 74 S 170 52 196 60 S 236 40 252 44 S 290 22 318 26 S 340 14 350 12 L 350 118 L 0 118 Z" fill="url(#sx-fill)"/>
  <path d="M0 96 C 26 92 40 78 64 80 S 104 92 128 74 S 170 52 196 60 S 236 40 252 44 S 290 22 318 26 S 340 14 350 12" fill="none" stroke="#5ef2ff" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;

const PEER = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#ff6b8b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

/** The four layers, bottom first. */
export const dashboardLayers = (): string => `
  <div class="ly shell" data-label="App shell" data-note="Frame · sidebar · grid">
    <div class="bar"><i></i><i></i><i></i><span class="url">stratum.app/overview</span></div>
    <div class="side"><b></b><i class="on"></i><i></i><i></i><i></i></div>
    <div class="grid"></div>
  </div>
  <div class="ly" data-label="Data" data-note="Live area chart" data-anchor="0.97 0.93">
    <div class="card chart"><header><b>Revenue</b><span>Last 30 days</span></header>${CHART}</div>
  </div>
  <div class="ly" data-label="Metrics" data-note="Counters · deltas" data-anchor="0.97 0.24">
    <div class="tiles">
      <div class="tile"><small>MRR</small><b>$48.2k</b><em>+12%</em></div>
      <div class="tile"><small>Active</small><b>3,912</b><em>+4%</em></div>
      <div class="tile"><small>Churn</small><b>1.8%</b><em class="down">−0.3</em></div>
    </div>
  </div>
  <div class="ly" data-label="Overlay" data-note="Toasts · presence" data-anchor="0.95 0.48">
    <div class="toast"><i>AC</i><span><b>Acme Inc.</b> upgraded to Pro</span></div>
    <div class="tip"><b>$2,940</b>Dec 14</div>
    <span class="dot"></span>
    <div class="peer">${PEER}<span>Mia</span></div>
  </div>`;

/** The landing-page section around it (original copy). */
const HERO = `
  <style>
    .sh { position:absolute; inset:0; overflow:hidden; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; color:#eef0ff;
      background: radial-gradient(70% 90% at 72% 52%, #1d1f4a 0%, #10112a 46%, #08091a 100%); }
    .sh::before { content:''; position:absolute; left:52%; top:12%; width:420px; height:340px; border-radius:50%;
      background: radial-gradient(closest-side, rgba(139,123,255,.28), transparent); filter: blur(10px); }
    .sh nav { position:absolute; left:34px; right:34px; top:22px; display:flex; align-items:center; justify-content:space-between; font-size:12.5px; font-weight:600; z-index:2; }
    .sh .brand { display:flex; align-items:center; gap:9px; font-size:15px; font-weight:750; letter-spacing:-.01em; }
    .sh .brand i { width:18px; height:18px; border-radius:6px; background: conic-gradient(from 200deg, #8b7bff, #5ef2ff, #8b7bff); }
    .sh .links { display:flex; gap:22px; color: rgba(238,240,255,.66); }
    .sh .copy { position:absolute; left:34px; top:112px; width:262px; }
    .sh .kick { font: 600 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.22em; color:#a99cff; }
    .sh h1 { margin:14px 0 0; font-size:37px; line-height:1.02; font-weight:760; letter-spacing:-.035em; }
    .sh h1 em { display:block; font: italic 400 39px/1.05 Georgia, 'Times New Roman', serif; letter-spacing:-.02em; color:#c9c1ff; }
    .sh p { margin:16px 0 0; font-size:12.5px; line-height:1.55; color: rgba(238,240,255,.68); }
    .sh .cta { display:flex; gap:10px; margin-top:22px; font-size:12px; font-weight:650; }
    .sh .cta span { padding:9px 15px; border-radius:999px; }
    .sh .cta .go { background:#eef0ff; color:#141530; }
    .sh .cta .ghost { box-shadow: inset 0 0 0 1.5px rgba(238,240,255,.28); }
    .sh ane-exploded-stack { position:absolute; left:300px; top:40px; width:494px; height:404px; }
    ${DASHBOARD_CSS}
  </style>
  <div class="sh">
    <nav><span class="brand"><i></i>Stratum</span><span class="links"><span>Product</span><span>Docs</span><span>Pricing</span><span>Sign in</span></span></nav>
    <div class="copy">
      <div class="kick">ANATOMY OF A DASHBOARD</div>
      <h1>Built in layers.<em>Shipped as one.</em></h1>
      <p>Every surface is its own component. Hover the preview to take it apart, then watch it lock back together, pixel for pixel.</p>
      <div class="cta"><span class="go">Start building</span><span class="ghost">Read the docs</span></div>
    </div>
    <ane-exploded-stack class="sx" layer-width="420" layer-height="272" gap="88" tilt="54" twist="-32" label="Stratum dashboard, layer by layer">
      ${dashboardLayers()}
    </ane-exploded-stack>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  duration: 10000,
  poster: 3600,
  capture: { gifFps: 15, gifColors: 128, crf: 22 },
  play(stage) {
    stage.innerHTML = HERO + CURSOR;
    const stack = stage.querySelector<ExplodedStackElement>('ane-exploded-stack')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    let cx = 760;
    let cy = 470;
    const tag = (i: number): HTMLElement => stack.shadowRoot!.querySelectorAll<HTMLElement>('.tag')[i]!;
    const show = (x: number, y: number, on = true): void => {
      cx = x;
      cy = y;
      cursor.style.opacity = on ? '1' : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    };
    const ev = (target: EventTarget, type: string): void => {
      target.dispatchEvent(new PointerEvent(type, { clientX: s.left + cx, clientY: s.top + cy, pointerId: 7, pointerType: 'mouse', bubbles: type === 'pointermove', composed: type === 'pointermove' }));
    };
    const glide = (t0: number, t1: number, x1: number, y1: number, move = true): Array<[number, () => void]> => {
      const out: Array<[number, () => void]> = [];
      let from: [number, number] | null = null;
      for (let t = t0; t <= t1; t += 33) {
        out.push([t, () => {
          from ??= [cx, cy];
          const u = Math.min(1, (t - t0) / (t1 - t0));
          const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
          show(from[0] + (x1 - from[0]) * e, from[1] + (y1 - from[1]) * e);
          if (move) ev(stack, 'pointermove');
        }]);
      }
      return out;
    };
    // Tag positions are read when the cursor heads for them (they follow the layers).
    const toTag = (t0: number, t1: number, i: number): Array<[number, () => void]> => {
      const out: Array<[number, () => void]> = [];
      let from: [number, number] | null = null;
      for (let t = t0; t <= t1; t += 33) {
        out.push([t, () => {
          from ??= [cx, cy];
          const r = tag(i).getBoundingClientRect();
          const x1 = r.left - s.left + 30;
          const y1 = r.top - s.top + 8;
          const u = Math.min(1, (t - t0) / (t1 - t0));
          const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
          show(from[0] + (x1 - from[0]) * e, from[1] + (y1 - from[1]) * e);
          ev(stack, 'pointermove');
        }]);
      }
      return out;
    };
    return timeline([
      [600, () => show(cx, cy)],
      ...glide(600, 1300, 600, 300),
      // Hover: the dashboard comes apart.
      [1300, () => ev(stack, 'pointerenter')],
      ...glide(1340, 2500, 520, 250),
      // Inspect the chart layer from its callout, then the overlay.
      ...toTag(2600, 3300, 1),
      [3330, () => ev(tag(1), 'pointerenter')],
      [4500, () => ev(tag(1), 'pointerleave')],
      ...toTag(4520, 4900, 3),
      [4930, () => ev(tag(3), 'pointerenter')],
      [6000, () => ev(tag(3), 'pointerleave')],
      // Look around the stack, then leave: it locks back together.
      ...glide(6020, 6900, 430, 330),
      [6920, () => ev(stack, 'pointerleave')],
      ...glide(6930, 7500, 300, 470, false),
      [7520, () => show(cx, cy, false)],
    ]);
  },
};

export default scene;
