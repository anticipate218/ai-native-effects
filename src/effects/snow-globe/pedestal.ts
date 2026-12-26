/**
 * The turned wooden base with a brass collar and an engraved brass plate, painted once with Canvas 2D.
 */
import { createRandom } from '../../core/math';

export type BaseName = 'walnut' | 'oak' | 'ivory' | 'onyx';

/** Edge, lit side, body, shaded side. */
export const WOODS: Readonly<Record<BaseName, readonly [string, string, string, string]>> = {
  walnut: ['#1f0e07', '#8a4d29', '#552b16', '#2c150a'],
  oak: ['#5b3816', '#dfae6c', '#b07c43', '#6d4520'],
  ivory: ['#948a76', '#fffaf0', '#e4dac3', '#ab9f86'],
  onyx: ['#04050a', '#5d6476', '#1c2030', '#090b12'],
};

/** Base size relative to the globe radius R. */
export const BASE_WIDTH = 1.86;
export const BASE_HEIGHT = 0.66;

type Ctx = CanvasRenderingContext2D;

/** Perspective squash of the round edges. */
const SQUASH = 0.11;

function band(ctx: Ctx, cx: number, y0: number, y1: number, w0: number, w1: number): void {
  ctx.beginPath();
  ctx.moveTo(cx - w0, y0);
  ctx.ellipse(cx, y0, w0, w0 * SQUASH, 0, Math.PI, 0, true);
  ctx.lineTo(cx + w1, y1);
  ctx.ellipse(cx, y1, w1, w1 * SQUASH, 0, 0, Math.PI, false);
  ctx.closePath();
}

function across(ctx: Ctx, cx: number, half: number, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

function brass(ctx: Ctx, cx: number, half: number): CanvasGradient {
  return across(ctx, cx, half, [[0, '#3d2a0c'], [0.12, '#a57a2c'], [0.3, '#ffe9a8'], [0.44, '#c99c3f'], [0.7, '#8a6422'], [0.88, '#d9b057'], [1, '#3d2a0c']]);
}

/** The rim of a band catches a line of light. */
function lip(ctx: Ctx, cx: number, y: number, half: number, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(cx, y, half, half * SQUASH, 0, 0.04, Math.PI - 0.04, false);
  ctx.stroke();
}

/**
 * Paints the base into a `BASE_WIDTH R × BASE_HEIGHT R` box (CSS px, context already scaled for the
 * device). The collar sits at the top edge; the globe rests in it.
 */
export function paintPedestal(ctx: Ctx, R: number, base: BaseName, plate: string, seed: number): void {
  const w = R * BASE_WIDTH;
  const h = R * BASE_HEIGHT;
  const cx = w / 2;
  const [edge, lit, body, shade] = WOODS[base] ?? WOODS.walnut;
  const rnd = createRandom(seed * 211 + 5);
  ctx.clearRect(0, 0, w, h);

  const wood = (half: number): CanvasGradient => across(ctx, cx, half, [[0, edge], [0.1, shade], [0.3, lit], [0.52, body], [0.84, shade], [1, edge]]);

  // Body: a gently flaring drum.
  const top = h * 0.19;
  const bottom = h * 0.74;
  band(ctx, cx, top, bottom, R * 0.74, R * 0.83);
  ctx.fillStyle = wood(R * 0.83);
  ctx.fill();
  ctx.save();
  ctx.clip();
  const grain = base === 'ivory' ? 0.35 : base === 'onyx' ? 0.5 : 1;
  for (let i = 0; i < 46; i++) {
    const y = top + rnd() * (bottom - top + R * 0.12);
    const dark = rnd() > 0.3;
    ctx.strokeStyle = dark ? `rgba(20,8,2,${(0.08 + rnd() * 0.2) * grain})` : `rgba(255,214,160,${(0.05 + rnd() * 0.1) * grain})`;
    ctx.lineWidth = 0.5 + rnd() * 1.6;
    ctx.beginPath();
    const phase = rnd() * 6;
    const amp = 0.5 + rnd() * 2.2;
    for (let k = 0; k <= 40; k++) {
      const u = (k / 40) * 2 - 1;
      const x = cx + u * R * 0.84;
      const curve = Math.sqrt(Math.max(0, 1 - u * u)) * R * 0.8 * SQUASH;
      const py = y + curve - R * 0.06 + Math.sin(u * 5 + phase) * amp + Math.sin(u * 13 + phase * 2) * amp * 0.35;
      if (k) ctx.lineTo(x, py);
      else ctx.moveTo(x, py);
    }
    ctx.stroke();
  }
  // A soft gloss stripe down the lit side and shadow under the collar.
  const gloss = ctx.createLinearGradient(cx - R * 0.56, 0, cx - R * 0.3, 0);
  gloss.addColorStop(0, 'rgba(255,240,222,0)');
  gloss.addColorStop(0.5, 'rgba(255,240,222,0.22)');
  gloss.addColorStop(1, 'rgba(255,240,222,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(cx - R * 0.56, 0, R * 0.26, h);
  const under = ctx.createLinearGradient(0, top, 0, top + h * 0.2);
  under.addColorStop(0, 'rgba(0,0,0,0.45)');
  under.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = under;
  ctx.fillRect(0, top, w, h * 0.22 + R * 0.08);
  ctx.restore();

  // Plinth.
  band(ctx, cx, h * 0.72, h * 0.84, R * 0.9, R * 0.92);
  ctx.fillStyle = wood(R * 0.92);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fill();
  lip(ctx, cx, h * 0.72, R * 0.9, 'rgba(255,226,190,0.4)', 1.2);
  lip(ctx, cx, h * 0.84 - 1, R * 0.915, 'rgba(0,0,0,0.5)', 2);

  // Brass collar holding the glass.
  band(ctx, cx, h * 0.055, h * 0.19, R * 0.755, R * 0.77);
  ctx.fillStyle = brass(ctx, cx, R * 0.77);
  ctx.fill();
  lip(ctx, cx, h * 0.055, R * 0.755, 'rgba(255,244,205,0.9)', 1.4);
  lip(ctx, cx, h * 0.125, R * 0.763, 'rgba(60,40,8,0.55)', 1.2);
  lip(ctx, cx, h * 0.19, R * 0.77, 'rgba(0,0,0,0.45)', 1.6);

  if (plate) paintPlate(ctx, cx, h * 0.19 + (h * 0.55) / 2 + R * 0.074, R, plate);
}

function paintPlate(ctx: Ctx, cx: number, cy: number, R: number, text: string): void {
  const pw = R * 1.02;
  const ph = R * 0.215;
  const x = cx - pw / 2;
  const y = cy - ph / 2;
  const radius = ph * 0.22;
  const round = (inset: number): void => {
    ctx.beginPath();
    ctx.roundRect(x + inset, y + inset, pw - inset * 2, ph - inset * 2, Math.max(1, radius - inset));
  };
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = R * 0.05;
  ctx.shadowOffsetY = R * 0.018;
  round(0);
  ctx.fillStyle = '#8a6422';
  ctx.fill();
  ctx.restore();
  const g = ctx.createLinearGradient(x, y, x + pw, y + ph);
  for (const [at, color] of [[0, '#a87d30'], [0.22, '#f7dc92'], [0.45, '#c99d42'], [0.68, '#f2d382'], [1, '#8d6826']] as const) g.addColorStop(at, color);
  round(0);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(74,50,10,0.75)';
  ctx.lineWidth = Math.max(0.75, R * 0.006);
  round(ph * 0.12);
  ctx.stroke();
  for (const sx of [x + ph * 0.34, x + pw - ph * 0.34]) {
    ctx.fillStyle = '#7a5618';
    ctx.beginPath();
    ctx.arc(sx, cy, ph * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,190,0.8)';
    ctx.beginPath();
    ctx.arc(sx - ph * 0.02, cy - ph * 0.02, ph * 0.026, 0, Math.PI * 2);
    ctx.fill();
  }

  const room = pw - ph * 1.3;
  let size = ph * 0.54;
  const font = (px: number): string => `600 ${px}px Georgia, "Times New Roman", "Songti SC", serif`;
  ctx.font = font(size);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${size * 0.09}px`;
  const measured = ctx.measureText(text).width;
  if (measured > room) {
    size *= room / measured;
    ctx.font = font(size);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${size * 0.09}px`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Engraved: a lit lower edge under the dark cut.
  ctx.fillStyle = 'rgba(255,244,200,0.85)';
  ctx.fillText(text, cx + size * 0.045, cy + size * 0.06 + 1);
  ctx.fillStyle = '#4a3209';
  ctx.fillText(text, cx + size * 0.045, cy + size * 0.06);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
