import '../../src/effects/wax-seal';
import type { WaxSealElement } from '../../src/effects/wax-seal';
import { timeline, type Scene } from '../shared/scene';

const HERO = `
  <style>
    .mv { position:absolute; inset:0; background:#f2ebe0; color:#231b16; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; overflow:hidden; }
    .mv::before { content:''; position:absolute; inset:14px; border:1px solid rgba(35,27,22,.12); pointer-events:none; }
    .mv nav { position:absolute; left:36px; right:36px; top:26px; display:flex; align-items:center; justify-content:space-between; font-size:12px; font-weight:600; }
    .mv .brand { font: 600 17px/1 Georgia, 'Times New Roman', serif; letter-spacing:.04em; }
    .mv .links { display:flex; align-items:center; gap:20px; color:#6b5c52; }
    .mv .links .rsvp { padding:7px 14px; border-radius:999px; background:#231b16; color:#f4ede1; }
    .mv .copy { position:absolute; left:38px; top:96px; width:310px; }
    .mv .kicker { font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.22em; color:#8f1d24; }
    .mv h1 { margin:16px 0 0; font: 400 44px/1.04 Georgia, 'Times New Roman', serif; letter-spacing:-.024em; }
    .mv h1 i { color:#8f1d24; }
    .mv p { margin:14px 0 0; font-size:13px; line-height:1.6; color:#5a4d44; max-width:292px; }
    .mv .meta { margin-top:24px; display:flex; gap:24px; border-top:1px solid rgba(35,27,22,.12); padding-top:16px; }
    .mv .meta b { display:block; font:400 18px/1 Georgia, 'Times New Roman', serif; }
    .mv .meta span { display:block; margin-top:5px; font:600 9px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; color:#7c6d62; }
    .mv .env { position:absolute; left:386px; top:76px; width:376px; height:324px; border-radius:14px; background:#e8decb; box-shadow: 0 28px 54px -30px rgba(35,27,22,.48), inset 0 0 0 1px rgba(35,27,22,.1); overflow:hidden; }
    .mv .flap { position:absolute; left:-40px; right:-40px; top:-110px; height:280px; background:linear-gradient(180deg, #f3ecdf 0%, #e5dac5 100%); transform:rotate(0deg); clip-path: polygon(0 0, 100% 0, 50% 100%); box-shadow: 0 10px 24px -10px rgba(35,27,22,.28); }
    .mv .crease-l { position:absolute; left:0; top:0; width:50%; height:170px; border-bottom:1px solid rgba(35,27,22,.08); transform-origin:0 0; transform:skewY(22deg); pointer-events:none; }
    .mv .crease-r { position:absolute; right:0; top:0; width:50%; height:170px; border-bottom:1px solid rgba(35,27,22,.08); transform-origin:100% 0; transform:skewY(-22deg); pointer-events:none; }
    .mv .seal-slot { position:absolute; left:50%; top:166px; transform:translate(-50%, -50%); width:176px; height:176px; display:flex; align-items:center; justify-content:center; }
    .mv .badge { position:absolute; left:20px; bottom:18px; padding:6px 11px; border-radius:999px; background:rgba(242,235,224,.88); border:1px solid rgba(35,27,22,.14); font:700 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; color:#5a4d44; }
    .mv .badge.broken { color:#8f1d24; border-color:rgba(143,29,36,.3); }
    .mv .reseal { position:absolute; right:20px; bottom:18px; padding:6px 12px; border-radius:999px; background:#231b16; color:#f4ede1; font:600 10.5px/1 ui-sans-serif,system-ui,sans-serif; }
  </style>
  <div class="mv">
    <nav>
      <span class="brand">MAISON VÉLIN</span>
      <span class="links"><span>Archive</span><span>Editions</span><span class="rsvp">RSVP</span></span>
    </nav>
    <div class="copy">
      <div class="kicker">AUTUMN SALON · NO. 14</div>
      <h1>Sealed in<br><i>crimson wax.</i></h1>
      <p>An interactive brass-die wax seal. Move across the relief to catch the light, click to break the seal, or pour and stamp anew.</p>
      <div class="meta">
        <div><b>Oct 24</b><span>PARIS</span></div>
        <div><b>19:30</b><span>PRIVATE VIEW</span></div>
        <div><b>No. 014</b><span>INVITATION</span></div>
      </div>
    </div>
    <div class="env">
      <div class="flap"></div>
      <div class="seal-slot">
        <ane-wax-seal monogram="V" color="#8f1d24" accent="#e4b96b" motif="wreath" gold="0.52" gloss="0.74" seed="7" state="stamped" duration="580" style="--ane-size:176px"></ane-wax-seal>
      </div>
      <span class="badge">SEALED · INTACT</span>
      <span class="reseal">Reseal</span>
    </div>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  duration: 8000,
  poster: 1000,
  capture: { gifFps: 12, gifColors: 64, gifDither: 'none', crf: 24 },
  play(stage) {
    stage.innerHTML = HERO + CURSOR;
    const seal = stage.querySelector('ane-wax-seal') as WaxSealElement;
    const badge = stage.querySelector('.badge') as HTMLElement;
    const cursor = stage.querySelector('.cursor') as SVGElement;

    const setCursor = (x: number, y: number, show = true) => {
      cursor.style.transform = `translate(${x}px, ${y}px)`;
      cursor.style.opacity = show ? '1' : '0';
    };

    const sendPointer = (type: string, x: number, y: number) => {
      const rect = stage.getBoundingClientRect();
      seal.dispatchEvent(
        new PointerEvent(type, {
          clientX: rect.left + x,
          clientY: rect.top + y,
          bubbles: true,
          composed: true,
        }),
      );
    };

    // Seal centre is at (386 + 188, 76 + 166) = (574, 242)
    const cx = 574;
    const cy = 242;

    const steps: Array<[number, () => void]> = [
      [200, () => { setCursor(510, 195); sendPointer('pointermove', 510, 195); }],
      [600, () => { setCursor(545, 210); sendPointer('pointermove', 545, 210); }],
      [1000, () => { setCursor(605, 225); sendPointer('pointermove', 605, 225); }],
      [1400, () => { setCursor(615, 268); sendPointer('pointermove', 615, 268); }],
      [1750, () => { setCursor(cx, cy); sendPointer('pointermove', cx, cy); }],
      [1950, () => { sendPointer('pointerdown', cx, cy); }],
      [2120, () => {
        sendPointer('pointerup', cx, cy);
        badge.textContent = 'OPENED · BROKEN';
        badge.classList.add('broken');
      }],
      [3600, () => { setCursor(722, 376); }],
      [3850, () => {
        seal.reset();
        badge.textContent = 'POURING · MOLTEN';
        badge.classList.remove('broken');
      }],
      [4900, () => {
        seal.stamp();
        badge.textContent = 'SEALED · INTACT';
      }],
      [6100, () => { setCursor(540, 220); sendPointer('pointermove', 540, 220); }],
      [6700, () => { sendPointer('pointerleave', 780, 400); setCursor(780, 400, false); }],
    ];

    return timeline(steps);
  },
};

export default scene;
