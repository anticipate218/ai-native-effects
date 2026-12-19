import { createRandom } from '../../core/math';

export const WAX_MOTIFS = ['wreath', 'ring', 'star', 'none'] as const;
export type WaxMotif = (typeof WAX_MOTIFS)[number];

export interface PuddleHarmonics {
  /** Four (amplitude, phase) pairs for angular frequencies 2, 3, 4, 5. */
  lobes: [number, number, number, number, number, number, number, number];
}

export interface CrackAngles {
  /** Three radial crack angles (radians) radiating from near the centre. */
  angles: [number, number, number];
  /** Slight centre offset of the fracture hub, in normalised seal radius. */
  hub: [number, number];
}

/** Sanitises the monogram text (up to 3 visible characters, uppercased for Latin). */
export function formatMonogram(raw: string | null | undefined): string {
  const trimmed = (raw ?? 'A').trim();
  if (!trimmed) return 'A';
  return Array.from(trimmed).slice(0, 3).join('').toUpperCase();
}

/** Deterministic organic edge lobes for the wax puddle. */
export function puddleHarmonics(seed: number): PuddleHarmonics {
  const rnd = createRandom(seed * 131 + 17);
  const a2 = 0.022 + rnd() * 0.024;
  const p2 = rnd() * Math.PI * 2;
  const a3 = 0.018 + rnd() * 0.022;
  const p3 = rnd() * Math.PI * 2;
  const a4 = 0.012 + rnd() * 0.016;
  const p4 = rnd() * Math.PI * 2;
  const a5 = 0.008 + rnd() * 0.012;
  const p5 = rnd() * Math.PI * 2;
  return { lobes: [a2, p2, a3, p3, a4, p4, a5, p5] };
}

/** Deterministic 3-way fracture hub and ray angles for the broken-seal state. */
export function crackGeometry(seed: number): CrackAngles {
  const rnd = createRandom(seed * 257 + 53);
  const base = rnd() * Math.PI * 2;
  const step1 = (Math.PI * 2) / 3 + (rnd() - 0.5) * 0.45;
  const step2 = (Math.PI * 2) / 3 + (rnd() - 0.5) * 0.45;
  const hubX = (rnd() - 0.5) * 0.12;
  const hubY = (rnd() - 0.5) * 0.12;
  return {
    angles: [base, base + step1, base + step1 + step2],
    hub: [hubX, hubY],
  };
}

/**
 * Paints a 256×256 grayscale heightfield of the brass-die stamp relief (0 = recessed well, 255 = raised relief).
 * Returns a Uint8Array of length 256*256 suitable for an R8 WebGL texture, or null if 2D canvas is unavailable.
 */
export function buildReliefHeightfield(monogram: string, motif: WaxMotif, size = 256): Uint8Array {
  const out = new Uint8Array(size * size);
  if (typeof document === 'undefined') return out;

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    return out;
  }
  if (!ctx) return out;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft blur gives the embossed relief realistic beveled slopes when differentiated in the shader.
  try {
    ctx.filter = `blur(${Math.max(1.2, size * 0.0085)}px)`;
  } catch {
    /* some shims ignore filter */
  }

  // Inner die ring
  if (motif !== 'none') {
    ctx.lineWidth = size * 0.018;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (motif === 'ring') {
    // Double beaded ring
    ctx.lineWidth = size * 0.01;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.77, 0, Math.PI * 2);
    ctx.stroke();
    const dots = 24;
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      const dx = cx + Math.cos(a) * r * 0.825;
      const dy = cy + Math.sin(a) * r * 0.825;
      ctx.beginPath();
      ctx.arc(dx, dy, size * 0.0085, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (motif === 'wreath') {
    // Laurel branches curving up both sides, tied at the bottom
    for (const side of [-1, 1]) {
      ctx.lineWidth = size * 0.011;
      ctx.beginPath();
      const startA = Math.PI * 0.5 + side * 0.14;
      const endA = -Math.PI * 0.5 - side * 0.16;
      ctx.arc(cx, cy, r * 0.76, startA, endA, side < 0);
      ctx.stroke();

      const leaves = 9;
      for (let i = 0; i < leaves; i++) {
        const t = (i + 0.6) / (leaves + 0.4);
        const ang = Math.PI * 0.5 - side * (0.22 + t * (Math.PI - 0.5));
        const lx = cx + Math.cos(ang) * r * 0.76;
        const ly = cy + Math.sin(ang) * r * 0.76;
        const tangent = ang - side * Math.PI * 0.5;
        for (const spread of [-0.52, 0.52]) {
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(tangent + spread);
          ctx.beginPath();
          ctx.ellipse(size * 0.026, 0, size * 0.028, size * 0.011, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    // Small star at the top crown
    drawStar(ctx, cx, cy - r * 0.75, 5, size * 0.026, size * 0.011);
  } else if (motif === 'star') {
    // Eight-point compass star burst behind the monogram
    const rays = 16;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const inner = r * 0.62;
      const outer = i % 2 === 0 ? r * 0.83 : r * 0.74;
      ctx.lineWidth = i % 2 === 0 ? size * 0.014 : size * 0.009;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();
    }
  }

  // Monogram in the centre
  const text = formatMonogram(monogram);
  const chars = Array.from(text).length;
  const fontSize = chars === 1 ? size * 0.36 : chars === 2 ? size * 0.25 : size * 0.19;
  ctx.font = `700 ${Math.round(fontSize)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + fontSize * 0.04);

  try {
    const img = ctx.getImageData(0, 0, size, size).data;
    for (let i = 0, j = 0; i < out.length; i++, j += 4) {
      out[i] = img[j] ?? 0;
    }
  } catch {
    /* partial canvas shim */
  }
  return out;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  points: number,
  outerR: number,
  innerR: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}
