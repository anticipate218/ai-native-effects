import '../shared/debug';
import '../../src/effects/beam-border';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const effect = document.getElementById('effect')!;
const viewport = document.getElementById('viewport')!;
const log = document.getElementById('event-log')!;

mountPlayground({
  element: effect,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    color: '#7c5cff',
    accent: '#5ef2ff',
    radius: '16px',
    thickness: '2px',
    length: '0.28',
    beams: '1',
    glow: '0.6',
    attract: '120px',
    burst: 'on',
    speed: '1',
    motion: 'auto',
  },
  controls: [
    { type: 'color', attr: 'color', label: 'Color', value: '#7c5cff' },
    { type: 'color', attr: 'accent', label: 'Accent', value: '#5ef2ff' },
    { type: 'range', attr: 'radius', label: 'Radius', min: 0, max: 48, step: 1, value: 16, unit: 'px' },
    { type: 'range', attr: 'thickness', label: 'Thickness', min: 0.5, max: 8, step: 0.5, value: 2, unit: 'px' },
    { type: 'range', attr: 'length', label: 'Tail length', min: 0.05, max: 0.9, step: 0.01, value: 0.28 },
    { type: 'range', attr: 'beams', label: 'Beams', min: 1, max: 4, step: 1, value: 1 },
    { type: 'range', attr: 'glow', label: 'Glow', min: 0, max: 1, step: 0.05, value: 0.6 },
    { type: 'range', attr: 'attract', label: 'Attract', min: 0, max: 400, step: 10, value: 120, unit: 'px' },
    { type: 'select', attr: 'burst', label: 'Burst', options: ['on', 'off'], value: 'on' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  snippets: (attrs) => ({
    HTML: `<script type="module" src="${CDN}/effects/beam-border.js"></script>\n\n<ane-beam-border${attrString(attrs)}>\n  <article class="plan">…</article>\n</ane-beam-border>`,
    React: `import 'ai-native-effects/beam-border';\n\nexport function Plan() {\n  return (\n    <ane-beam-border${attrString(attrs)}>\n      <article className="plan">…</article>\n    </ane-beam-border>\n  );\n}`,
    Vue: `<script setup lang="ts">\nimport 'ai-native-effects/beam-border';\n</script>\n\n<template>\n  <ane-beam-border${attrString(attrs)}>\n    <article class="plan">…</article>\n  </ane-beam-border>\n</template>`,
  }),
});

let bursts = 0;
effect.addEventListener('ane-beam-burst', (event) => {
  const at = (event as CustomEvent<{ at: number }>).detail.at;
  bursts += 1;
  log.textContent = `ane-beam-burst #${bursts} from ${Math.round(at * 100)}% of the way round`;
});

document.querySelectorAll<HTMLButtonElement>('.viewport-tools button').forEach((button) => {
  button.addEventListener('click', () => {
    viewport.dataset.bg = button.dataset.bg;
    document.querySelectorAll('.viewport-tools button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  });
});
