import '../shared/debug';
import '../../src/effects/wax-seal';
import type { WaxSealElement } from '../../src/effects/wax-seal';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const effect = document.getElementById('effect') as WaxSealElement;
const viewport = document.getElementById('viewport')!;
const statusEl = document.getElementById('ws-status')!;
const monoInput = document.getElementById('ws-mono') as HTMLInputElement;
const palettesHost = document.getElementById('ws-palettes')!;

const PALETTES = [
  { name: 'Crimson', color: '#8f1d24', accent: '#e4b96b' },
  { name: 'Forest', color: '#1f4d3a', accent: '#dfc07a' },
  { name: 'Navy', color: '#1d3258', accent: '#d9e0ec' },
  { name: 'Obsidian', color: '#262326', accent: '#d9915c' },
] as const;

function updateStatus(): void {
  statusEl.textContent = `state: ${effect.state}`;
}

mountPlayground({
  element: effect,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    monogram: 'A',
    motif: 'wreath',
    state: 'stamped',
    color: '#8f1d24',
    accent: '#e4b96b',
    gold: '0.45',
    gloss: '0.68',
    seed: '1',
    size: '220px',
    speed: '1',
    motion: 'auto',
  },
  controls: [
    { type: 'select', attr: 'motif', label: 'Motif', options: ['wreath', 'ring', 'star', 'none'], value: 'wreath' },
    { type: 'select', attr: 'state', label: 'State', options: ['stamped', 'molten', 'broken'], value: 'stamped' },
    { type: 'color', attr: 'color', label: 'Wax color', value: '#8f1d24' },
    { type: 'color', attr: 'accent', label: 'Metallic rub', value: '#e4b96b' },
    { type: 'range', attr: 'gold', label: 'Gold rubbing', min: 0, max: 1, step: 0.05, value: 0.5 },
    { type: 'range', attr: 'gloss', label: 'Gloss', min: 0, max: 1, step: 0.05, value: 0.7 },
    { type: 'range', attr: 'seed', label: 'Seed', min: 1, max: 50, step: 1, value: 7 },
    { type: 'range', attr: 'size', label: 'Size', min: 140, max: 320, step: 4, value: 240, unit: 'px' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  snippets: (attrs) => ({
    HTML: `<script type="module" src="${CDN}/effects/wax-seal.js"></script>\n\n<ane-wax-seal${attrString(attrs)}></ane-wax-seal>`,
    React: `import 'ai-native-effects/wax-seal';\n\nexport function Demo() {\n  return <ane-wax-seal${attrString(attrs)} />;\n}`,
    Vue: `<script setup lang="ts">\nimport 'ai-native-effects/wax-seal';\n</script>\n\n<template>\n  <ane-wax-seal${attrString(attrs)} />\n</template>`,
  }),
});

for (const p of PALETTES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn small';
  btn.textContent = p.name;
  btn.addEventListener('click', () => {
    effect.setAttribute('color', p.color);
    effect.setAttribute('accent', p.accent);
  });
  palettesHost.appendChild(btn);
}

const applyMono = () => {
  const v = monoInput.value.trim().slice(0, 3) || 'V';
  effect.setAttribute('monogram', v);
};
document.getElementById('ws-apply')!.addEventListener('click', applyMono);
monoInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyMono();
});

document.getElementById('ws-pour')!.addEventListener('click', () => {
  effect.reset();
  updateStatus();
});
document.getElementById('ws-stamp')!.addEventListener('click', () => {
  effect.stamp();
  updateStatus();
});
document.getElementById('ws-break')!.addEventListener('click', () => {
  effect.break();
  updateStatus();
});

effect.addEventListener('ane-wax-seal-change', updateStatus);
updateStatus();

document.querySelectorAll<HTMLButtonElement>('.viewport-tools button').forEach((button) => {
  button.addEventListener('click', () => {
    viewport.dataset.bg = button.dataset.bg;
    document.querySelectorAll('.viewport-tools button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  });
});
