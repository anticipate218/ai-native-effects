import '../shared/debug';
import '../../src/effects/knit';
import type { KnitElement } from '../../src/effects/knit';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as KnitElement;
const state = document.getElementById('state')!;
const form = document.getElementById('text-form') as HTMLFormElement;
const input = document.getElementById('text-input') as HTMLInputElement;
const palettes = document.getElementById('palettes')!;
const viewport = document.getElementById('viewport')!;

const PALETTES = [
  { name: 'Holiday', color: '#a8242c', contrast: '#f1e6d0', accent: '#1d4a3b' },
  { name: 'Nordic', color: '#1f2f4d', contrast: '#efe9dc', accent: '#b8442f' },
  { name: 'Oatmeal', color: '#ddcfb6', contrast: '#5b3424', accent: '#7f8f5e' },
  { name: 'Forest', color: '#2d4a3a', contrast: '#f3e6c8', accent: '#c99a3a' },
] as const;

const playground = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    motif: 'fairisle', stitch: '18', fuzz: '0.5', give: '1', duration: '2800',
    color: '#a8242c', contrast: '#f1e6d0', accent: '#1d4a3b', speed: '1', motion: 'auto',
  },
  controls: [
    { type: 'segmented', attr: 'motif', label: 'Motif', options: ['fairisle', 'snow', 'stripes', 'none'], value: 'fairisle' },
    { type: 'range', attr: 'stitch', label: 'Stitch (px)', min: 10, max: 36, step: 1, value: 18, unit: '' },
    { type: 'range', attr: 'fuzz', label: 'Fuzz', min: 0, max: 1, step: 0.05, value: 0.5, unit: '' },
    { type: 'range', attr: 'give', label: 'Give', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'duration', label: 'Knit time (ms)', min: 800, max: 8000, step: 100, value: 2800, unit: '' },
    { type: 'color', attr: 'color', label: 'Main yarn', value: '#a8242c' },
    { type: 'color', attr: 'contrast', label: 'Text yarn', value: '#f1e6d0' },
    { type: 'color', attr: 'accent', label: 'Motif yarn', value: '#1d4a3b' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  onChange: (attr, value) => {
    if (attr === 'color' || attr === 'contrast' || attr === 'accent') syncPalettes(attr, value);
  },
  snippets: (attrs) => {
    const text = el.getAttribute('text') ?? '';
    const html = attrString({ text, ...attrs });
    return {
      HTML: `<script type="module" src="${CDN}/effects/knit.js"></script>\n\n<ane-knit${html} style="min-height:420px"></ane-knit>`,
      React: `import 'ai-native-effects/knit';\n\nexport function Sweater() {\n  return <ane-knit${html} style={{ minHeight: 420 }} />;\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/knit';\n</script>\n\n<template>\n  <ane-knit${html} style="min-height:420px" />\n</template>`,
      'JS API': `import 'ai-native-effects/knit';\n\nconst sweater = document.querySelector('ane-knit');\n// Unravels down to the first row that changes, then knits the new text.\nawait sweater.knit('COZY');\nsweater.addEventListener('ane-knit-done', (e) => console.log('knitted', e.detail.text));\n\n// Or let your app drive it, e.g. as an upload progress bar:\nsweater.setAttribute('progress', '0.4');`,
    };
  },
});

// Palette presets set the three yarns at once.
for (const p of PALETTES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn small';
  button.dataset.palette = p.name;
  button.innerHTML = `<i aria-hidden="true"><b style="background:${p.color}"></b><b style="background:${p.contrast}"></b><b style="background:${p.accent}"></b></i>${p.name}`;
  button.addEventListener('click', () => {
    playground.set('color', p.color);
    playground.set('contrast', p.contrast);
    playground.set('accent', p.accent);
  });
  palettes.append(button);
}
function syncPalettes(_attr: string, _value: string | null): void {
  const c = el.getAttribute('color');
  const t = el.getAttribute('contrast');
  const a = el.getAttribute('accent');
  palettes.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    const p = PALETTES.find((q) => q.name === b.dataset.palette)!;
    b.setAttribute('aria-pressed', String(p.color === c && p.contrast === t && p.accent === a));
  });
}
syncPalettes('color', null);

/**
 * On phones the controls sit below the swatch, so it can be scrolled out of view when a button is
 * pressed, and changes made out of view apply at once. Bring it back first so the knitting is seen.
 */
async function showSwatch(): Promise<void> {
  const r = viewport.getBoundingClientRect();
  const seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if (seen >= r.height * 0.5) return;
  viewport.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  // Give the element's IntersectionObserver a moment to report it on screen.
  await new Promise((resolve) => setTimeout(resolve, 150));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim().toUpperCase();
  if (!text) return;
  input.blur();
  await showSwatch();
  void el.knit(text);
  // Refresh the snippets with the new text (re-applying a control re-renders them).
  playground.set('motif', el.getAttribute('motif') ?? 'fairisle');
});
document.getElementById('unravel')!.addEventListener('click', async () => {
  await showSwatch();
  void el.unravel();
});
document.getElementById('reknit')!.addEventListener('click', async () => {
  await showSwatch();
  void el.knit();
});

window.setInterval(() => {
  const pct = Math.round(el.knitted * 100);
  state.textContent = !el.webgl ? `${pct}% knitted (no WebGL)` : el.phase === 'idle' ? `${pct}% knitted` : `${el.phase} · ${pct}%`;
}, 200);
