import '../../src/effects/knit';
import type { KnitElement } from '../../src/effects/knit';
import { timeline, type Scene } from '../shared/scene';

/** A "your words, knitted in" hero for a fictional knitwear label (original copy). The swatch is the effect. */
export const HERO = `
  <style>
    .wg { position:absolute; inset:0; background:#efe7da; color:#2a1d17; font-family: ui-sans-serif, system-ui, 'Segoe UI', sans-serif; overflow:hidden; }
    .wg nav { position:absolute; left:34px; right:34px; top:22px; display:flex; align-items:center; justify-content:space-between; font-size:12.5px; font-weight:600; }
    .wg .brand { display:flex; align-items:center; gap:9px; font: 600 17px/1 Georgia, 'Times New Roman', serif; letter-spacing:.005em; }
    .wg .brand svg { width:22px; height:22px; color:#a8242c; }
    .wg .links { display:flex; align-items:center; gap:22px; }
    .wg .links span { opacity:.7; }
    .wg .links .bag { opacity:1; padding:8px 14px; border-radius:999px; background:#2a1d17; color:#f4ede1; }
    .wg .copy { position:absolute; left:36px; top:92px; width:318px; }
    .wg .kicker { font:700 10px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.22em; color:#a8242c; }
    .wg h1 { margin:16px 0 0; font: 400 47px/1.02 Georgia, 'Times New Roman', serif; letter-spacing:-.028em; }
    .wg h1 i { color:#a8242c; }
    .wg p { margin:15px 0 0; font-size:13.5px; line-height:1.55; color:#5a4a40; max-width:300px; }
    .wg .form { display:flex; gap:8px; margin-top:22px; }
    .wg .field { position:relative; flex:1; height:42px; padding:0 14px; display:flex; align-items:center; border-radius:12px; background:#f8f3ea; box-shadow: inset 0 0 0 1.5px rgba(42,29,23,.16); font:700 15px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.24em; }
    .wg .field.on { box-shadow: inset 0 0 0 2px #a8242c, 0 0 0 4px rgba(168,36,44,.14); }
    .wg .field small { position:absolute; right:12px; font:600 10px/1 ui-sans-serif,system-ui,'Segoe UI',sans-serif; letter-spacing:.02em; color:#8a7a6f; }
    .wg .caret { display:inline-block; width:2px; height:18px; margin-left:2px; background:#a8242c; opacity:0; }
    .wg .go { height:42px; padding:0 18px; display:flex; align-items:center; border-radius:12px; background:#a8242c; color:#fff7ec; font-size:13px; font-weight:650; box-shadow: 0 8px 18px -10px rgba(168,36,44,.9); }
    .wg .go.on { background:#8d1b23; transform: translateY(1px); }
    .wg .facts { position:absolute; left:36px; bottom:30px; display:flex; gap:26px; }
    .wg .facts b { display:block; font: 400 21px/1 Georgia, 'Times New Roman', serif; }
    .wg .facts span { display:block; margin-top:5px; font:600 9.5px/1 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.14em; color:#7d6c62; }
    .wg .swatch { position:absolute; left:386px; top:66px; width:384px; height:356px; border-radius:22px; overflow:hidden; background:#e4d9c6; box-shadow: 0 26px 50px -28px rgba(42,29,23,.6), 0 0 0 6px #e6dccb; }
    .wg .label { position:absolute; right:18px; bottom:18px; padding:7px 11px 6px; border-radius:4px; background:#f6efe2; color:#2a1d17; font:700 9.5px/1.25 ui-monospace,'Cascadia Mono',Consolas,monospace; letter-spacing:.16em; text-align:center; box-shadow: 0 6px 14px -8px rgba(20,10,5,.7); outline:1px dashed rgba(168,36,44,.55); outline-offset:-4px; }
    .wg .label i { display:block; font-style:normal; font-weight:600; font-size:8px; letter-spacing:.2em; color:#a8242c; }
  </style>
  <div class="wg">
    <nav>
      <span class="brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M5.2 8.5c4 .3 8.6 2.6 11.8 7.4M4 12.6c3.6.2 7 2 9.3 5.6M8.6 4.2c3.8 1.6 7 5 8.3 10.2M13.6 3.7c2.6 2 4.4 5.1 4.7 8.9"/></svg>Woolgather</span>
      <span class="links"><span>Sweaters</span><span>Scarves</span><span>Personalise</span><span class="bag">Bag · 2</span></span>
    </nav>
    <div class="copy">
      <div class="kicker">PERSONALISED KNITWEAR</div>
      <h1>Your words,<br><i>knitted in.</i></h1>
      <p>Choose up to six letters. We knit them into a merino crew neck, stitch by stitch, in our studio.</p>
      <div class="form"><span class="field"><span class="word">WARM</span><span class="caret"></span><small>4 / 6</small></span><span class="go">Knit it</span></div>
    </div>
    <div class="facts">
      <div><b>100%</b><span>MERINO</span></div>
      <div><b>3 wks</b><span>KNIT TO ORDER</span></div>
      <div><b>Free</b><span>REPAIRS</span></div>
    </div>
    <div class="swatch">
      <ane-knit text="WARM" stitch="13" seed="7" trigger="instant" duration="2200" style="position:absolute;inset:0;min-height:0"></ane-knit>
      <span class="label">WOOLGATHER<i>NO. 0412 · MERINO</i></span>
    </div>
  </div>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));opacity:0"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const scene: Scene = {
  width: 800,
  height: 450,
  duration: 10000,
  poster: 1400,
  capture: { gifFps: 12, gifColors: 64, gifDither: 'none', crf: 24 },
  play(stage) {
    stage.innerHTML = `${HERO}${CURSOR}`;
    const knit = stage.querySelector<KnitElement>('ane-knit')!;
    const field = stage.querySelector<HTMLElement>('.field')!;
    const word = stage.querySelector<HTMLElement>('.word')!;
    const count = stage.querySelector<HTMLElement>('.field small')!;
    const caret = stage.querySelector<HTMLElement>('.caret')!;
    const go = stage.querySelector<HTMLElement>('.go')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const k = knit.getBoundingClientRect();
    // [time, x, y] in stage px: into the swatch (press and drag), to the field, the button, and back.
    // Each re-knit (unravel to the text, knit back) takes about 1.9 s at duration 2200, so the second
    // one ends near 9 s and the loop closes on the same finished swatch it started with.
    const way: Array<[number, number, number]> = [
      [300, 830, 300],
      [900, 600, 250],
      [1150, 590, 246],
      [1700, 548, 214],
      [2000, 548, 214],
      [2500, 190, 301],
      [3450, 190, 301],
      [3700, 300, 301],
      [3950, 300, 301],
      [4700, 580, 330],
      [5300, 590, 320],
      [5800, 190, 301],
      [6750, 190, 301],
      [7000, 300, 301],
      [7300, 300, 301],
      [8300, 640, 300],
      [9300, 830, 470],
    ];
    const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const pos = (t: number): [number, number] => {
      if (t <= way[0]![0]) return [way[0]![1], way[0]![2]];
      for (let n = 1; n < way.length; n++) {
        const [t1, x1, y1] = way[n]!;
        const [t0, x0, y0] = way[n - 1]!;
        if (t <= t1) {
          const u = ease((t - t0) / (t1 - t0));
          return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
        }
      }
      return [way.at(-1)![1], way.at(-1)![2]];
    };
    const inKnit = (x: number, y: number): boolean => x > k.left - s.left && x < k.right - s.left && y > k.top - s.top && y < k.bottom - s.top;
    let wasIn = false;
    let pressed = false;
    const at = (x: number, y: number) => ({ clientX: s.left + x, clientY: s.top + y, pointerType: 'mouse', pointerId: 1, bubbles: true });
    const step = (t: number) => () => {
      const [x, y] = pos(t);
      const on = t > 300 && t < 9300 && x < 800 && y < 450;
      cursor.style.opacity = on ? '1' : '0';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const inside = inKnit(x, y);
      if (inside || pressed) knit.dispatchEvent(new PointerEvent('pointermove', { ...at(x, y), buttons: pressed ? 1 : 0 }));
      else if (wasIn) knit.dispatchEvent(new PointerEvent('pointerleave'));
      wasIn = inside;
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 0; t <= 10000; t += 33) steps.push([t, step(t)]);
    const press = (): void => {
      pressed = true;
      const [x, y] = pos(1150);
      knit.dispatchEvent(new PointerEvent('pointerdown', { ...at(x, y), button: 0, buttons: 1 }));
    };
    const release = (): void => {
      pressed = false;
      const [x, y] = pos(1700);
      knit.dispatchEvent(new PointerEvent('pointerup', { ...at(x, y), button: 0, buttons: 0 }));
    };
    // Typing: clear the field, then type the new word letter by letter; the caret blinks while focused.
    const type = (start: number, next: string): Array<[number, () => void]> => {
      const out: Array<[number, () => void]> = [[start, () => field.classList.add('on')]];
      const old = word.textContent ?? '';
      let t = start + 250;
      for (let n = old.length - 1; n >= 0; n--, t += 70) {
        const text = old.slice(0, n);
        out.push([t, () => ((word.textContent = text), (count.textContent = `${text.length} / 6`))]);
      }
      for (let n = 1; n <= next.length; n++, t += 120) {
        const text = next.slice(0, n);
        out.push([t, () => ((word.textContent = text), (count.textContent = `${text.length} / 6`))]);
      }
      for (let b = start; b < t + 500; b += 250) out.push([b, () => (caret.style.opacity = ((b - start) / 250) % 2 === 0 ? '1' : '0')]);
      out.push([t + 600, () => ((caret.style.opacity = '0'), field.classList.remove('on'))]);
      return out;
    };
    const knitIt = (when: number, text: string): Array<[number, () => void]> => [
      [when, () => go.classList.add('on')],
      [when + 140, () => go.classList.remove('on')],
      [when + 60, () => void knit.knit(text)],
    ];
    return timeline([
      ...steps,
      [1150, press],
      [1700, release],
      ...type(2550, 'COZY'),
      ...knitIt(3750, 'COZY'),
      ...type(5850, 'WARM'),
      ...knitIt(7050, 'WARM'),
    ]);
  },
};

export default scene;
