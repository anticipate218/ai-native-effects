import '../../src/effects/beam-border';
import type { BeamBorderElement } from '../../src/effects/beam-border';
import { timeline, type Scene } from '../shared/scene';

const FONT = "ui-sans-serif,system-ui,'Segoe UI',sans-serif";

const check = (color: string): string =>
  `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" style="flex:none"><circle cx="8" cy="8" r="7" fill="${color}" fill-opacity=".14"/><path d="m5 8.2 2 2 4-4.4" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

interface Plan {
  name: string;
  blurb: string;
  price: string;
  features: string[];
  cta: string;
}

/** Original copy for a three-tier pricing section. */
const PLANS: Plan[] = [
  { name: 'Starter', blurb: 'For side projects and demos.', price: '$0', features: ['1 project', 'Community support', '5 GB storage', 'Basic analytics'], cta: 'Start for free' },
  { name: 'Pro', blurb: 'For teams that ship every week.', price: '$24', features: ['Unlimited projects', 'Priority support', '100 GB storage', 'Advanced analytics'], cta: 'Choose Pro' },
  { name: 'Scale', blurb: 'For organisations at scale.', price: '$79', features: ['SSO and audit logs', 'Dedicated manager', '1 TB storage', '99.99% uptime SLA'], cta: 'Contact sales' },
];

const planBody = (plan: Plan, featured: boolean): string => `
  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
    <b style="font-size:14px;font-weight:650;letter-spacing:-.01em">${plan.name}</b>
    ${featured ? '<span style="padding:3px 9px;border-radius:999px;font-size:10.5px;font-weight:600;color:#e9e4ff;background:linear-gradient(90deg,rgba(124,92,255,.32),rgba(94,242,255,.22));box-shadow:inset 0 0 0 1px rgba(180,165,255,.35)">Most popular</span>' : ''}
  </div>
  <p style="margin:5px 0 0;font-size:11.5px;line-height:1.45;white-space:nowrap;color:rgba(232,235,250,.56)">${plan.blurb}</p>
  <div style="margin-top:10px;display:flex;align-items:baseline;gap:5px">
    <span style="font-size:34px;font-weight:700;letter-spacing:-.04em">${plan.price}</span>
    <span style="font-size:11.5px;color:rgba(232,235,250,.5)">/ month</span>
  </div>
  <div style="height:1px;margin:12px 0 10px;background:rgba(255,255,255,${featured ? '.1' : '.07'})"></div>
  <ul style="margin:0 0 14px;padding:0;list-style:none;display:grid;gap:6px;font-size:12px;color:rgba(232,235,250,${featured ? '.86' : '.7'})">
    ${plan.features.map((f) => `<li style="display:flex;align-items:center;gap:8px">${check(featured ? '#7ce8ff' : '#9aa3c7')}${f}</li>`).join('')}
  </ul>
  <button type="button" class="${featured ? 'cta' : ''}" style="margin-top:auto;height:34px;border-radius:10px;font:600 12.5px ${FONT};cursor:pointer;${
    featured
      ? 'border:0;color:#0c0e1f;background:linear-gradient(180deg,#ffffff,#dcdcf5);box-shadow:0 6px 18px rgba(124,92,255,.35)'
      : 'border:1px solid rgba(255,255,255,.12);color:#e8ebfa;background:rgba(255,255,255,.03)'
  }">${plan.cta}</button>`;

const card = (plan: Plan): string =>
  `<article style="display:flex;flex-direction:column;padding:18px;border-radius:18px;background:linear-gradient(180deg,#10132b,#0b0d1f);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)">${planBody(plan, false)}</article>`;

const featured = (plan: Plan): string => `
  <ane-beam-border radius="18" thickness="2.5" length="0.34" glow="1" track="rgba(255,255,255,0.1)" style="display:block">
    <article style="height:100%;box-sizing:border-box;display:flex;flex-direction:column;padding:18px;border-radius:inherit;background:radial-gradient(120% 70% at 50% 0%,rgba(124,92,255,.16),transparent 60%),linear-gradient(180deg,#151937,#0d1026)">${planBody(plan, true)}</article>
  </ane-beam-border>`;

const CURSOR = `<svg class="cursor" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="position:absolute;left:0;top:0;pointer-events:none;z-index:5;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));opacity:0;transform-origin:5px 3px"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.9-1.3-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

const PAGE = `
  <div style="position:absolute;inset:0;background:radial-gradient(80% 70% at 50% -12%,#1b1f4a 0%,#0a0c1d 58%,#06070f 100%)"></div>
  <div style="position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:32px 32px;-webkit-mask-image:radial-gradient(70% 55% at 50% 20%,#000,transparent);mask-image:radial-gradient(70% 55% at 50% 20%,#000,transparent)"></div>
  <div style="position:absolute;left:40px;right:40px;top:22px;font-family:${FONT};color:#eef0ff">
    <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:rgba(238,240,255,.62)">
      <span style="display:flex;align-items:center;gap:8px;color:#fff;font-weight:650;font-size:13.5px"><i style="width:14px;height:14px;border-radius:50%;background:conic-gradient(from 210deg,#7c5cff,#5ef2ff,#7c5cff);box-shadow:0 0 10px rgba(124,92,255,.6)"></i>Arcline</span>
      <span style="display:flex;gap:22px;align-items:center"><span>Product</span><span>Customers</span><span style="color:#fff">Pricing</span><span>Docs</span><span style="padding:6px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16);color:#eef0ff">Sign in</span></span>
    </div>
    <div style="margin-top:20px;display:flex;align-items:flex-end;justify-content:space-between;gap:20px">
      <div>
        <div style="font-size:11px;font-weight:650;letter-spacing:.16em;color:#a99bff">PRICING</div>
        <h2 style="margin:6px 0 0;font-size:28px;line-height:1.1;font-weight:690;letter-spacing:-.03em">Plans that grow with your team</h2>
      </div>
      <div style="display:flex;padding:3px;border-radius:999px;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.09);font-size:11.5px;font-weight:600">
        <span style="padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.1);color:#fff">Monthly</span>
        <span style="padding:6px 12px;color:rgba(238,240,255,.6)">Yearly <span style="color:#7ce8ff">−20%</span></span>
      </div>
    </div>
  </div>
  <div class="plans" style="position:absolute;left:40px;right:40px;top:140px;bottom:20px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;font-family:${FONT};color:#eef0ff">
    ${card(PLANS[0]!)}${featured(PLANS[1]!)}${card(PLANS[2]!)}
  </div>
  ${CURSOR}`;

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

const scene: Scene = {
  width: 800,
  height: 450,
  // After the burst the beam re-forms on the top edge and cruises clockwise; it is back at the
  // start of the top edge (where it begins) after ~3.9 s, so the GIF loops without a jump.
  duration: 9400,
  poster: 4620,
  play(stage) {
    stage.innerHTML = PAGE;
    const el = stage.querySelector<BeamBorderElement>('ane-beam-border')!;
    const cta = stage.querySelector<HTMLButtonElement>('button.cta')!;
    const cursor = stage.querySelector<SVGElement>('.cursor')!;
    const s = stage.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const b = cta.getBoundingClientRect();
    // Card box and button centre in stage coordinates.
    const x0 = r.left - s.left;
    const y0 = r.top - s.top;
    const w = r.width;
    const h = r.height;
    const bx = b.left - s.left + b.width * 0.56;
    const by = b.top - s.top + b.height * 0.55;
    const way: Array<[number, number, number]> = [
      [0, x0 + w + 190, y0 + h + 60],
      [700, x0 + w + 190, y0 + h + 60],
      [1500, x0 + w + 30, y0 + h * 0.62],
      [2200, x0 + w + 26, y0 + 26],
      [2900, x0 + w * 0.55, y0 - 12],
      [3500, x0 + w * 0.22, y0 - 10],
      [4200, bx, by],
      [4500, bx, by],
      [5300, x0 + w + 210, y0 + h + 70],
      [9400, x0 + w + 210, y0 + h + 70],
    ];
    const pos = (t: number): [number, number] => {
      for (let k = 1; k < way.length; k++) {
        const [t1, x1, y1] = way[k]!;
        const [t0, xa, ya] = way[k - 1]!;
        if (t <= t1) {
          const u = ease(t1 === t0 ? 1 : (t - t0) / (t1 - t0));
          return [xa + (x1 - xa) * u, ya + (y1 - ya) * u];
        }
      }
      return [way.at(-1)![1], way.at(-1)![2]];
    };
    const step = (t: number) => () => {
      const [x, y] = pos(t);
      const shown = t >= 700 && t <= 5300;
      cursor.style.opacity = shown ? '1' : '0';
      const press = t >= 4240 && t <= 4380 ? ' scale(0.86)' : '';
      cursor.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${press}`;
      // The element listens on the window, like a real pointer anywhere on the page.
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: s.left + x, clientY: s.top + y, pointerType: 'mouse' }));
    };
    const steps: Array<[number, () => void]> = [];
    for (let t = 0; t <= 9400; t += 33) steps.push([t, step(t)]);
    step(0)();
    const label = cta.textContent!;
    return timeline([
      ...steps,
      [4300, () => {
        cta.style.filter = 'brightness(.9)';
        cta.dispatchEvent(new MouseEvent('click', { clientX: s.left + bx, clientY: s.top + by, bubbles: true, composed: true }));
      }],
      [4420, () => {
        cta.style.filter = '';
        cta.textContent = '✓ You’re on Pro';
      }],
      [8200, () => {
        cta.textContent = label;
      }],
    ]);
  },
};

export default scene;
