import '../shared/debug';
import '../../src/effects/caustics';
import type { CausticsElement } from '../../src/effects/caustics';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as CausticsElement;
const state = document.getElementById('state')!;
const shower = document.getElementById('shower') as HTMLButtonElement;

const playground = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    depth: '640', light: '1', waves: '1', scale: '1', ripple: '1', rain: '0', glints: '1', tile: '26', lanes: '0', mark: 'none',
    edges: 'walls', color: '#4cc6d3', floor: '#eef5f3', accent: '#173f63', speed: '1', motion: 'auto',
  },
  controls: [
    { type: 'range', attr: 'depth', label: 'Depth (px)', min: 120, max: 1200, step: 10, value: 640, unit: '' },
    { type: 'range', attr: 'light', label: 'Caustics', min: 0, max: 3, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'waves', label: 'Swell', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'scale', label: 'Wave size', min: 0.4, max: 3, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'ripple', label: 'Pointer ripples', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'rain', label: 'Rain (drops/s)', min: 0, max: 30, step: 1, value: 0, unit: '' },
    { type: 'range', attr: 'glints', label: 'Glints', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'tile', label: 'Tile (px)', min: 0, max: 64, step: 1, value: 26, unit: '' },
    { type: 'range', attr: 'lanes', label: 'Lanes', min: 0, max: 6, step: 1, value: 2, unit: '' },
    { type: 'select', attr: 'mark', label: 'Floor lettering', options: ['none', 'LIDO', 'SWIM', '1.4 M', 'DEEP END'], value: 'none' },
    { type: 'segmented', attr: 'edges', label: 'Edges', options: ['walls', 'open'], value: 'walls' },
    { type: 'color', attr: 'color', label: 'Water', value: '#4cc6d3' },
    { type: 'color', attr: 'floor', label: 'Tiles', value: '#eef5f3' },
    { type: 'color', attr: 'accent', label: 'Lanes and lettering', value: '#173f63' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  // "none" is the playground's label for no lettering: drop the attribute itself.
  onChange: (attr, value) => {
    if (attr === 'mark' && value === 'none') el.removeAttribute('mark');
    if (attr === 'rain') shower.setAttribute('aria-pressed', String(Number(value) > 0));
  },
  snippets: (attrs) => {
    const html = attrString(attrs);
    return {
      HTML: `<script type="module" src="${CDN}/effects/caustics.js"></script>\n\n<ane-caustics${html} style="min-height:520px">\n  <h1>Dive in.</h1>\n</ane-caustics>`,
      React: `import 'ai-native-effects/caustics';\n\nexport function Hero() {\n  return (\n    <ane-caustics${html} style={{ minHeight: 520 }}>\n      <h1>Dive in.</h1>\n    </ane-caustics>\n  );\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/caustics';\n</script>\n\n<template>\n  <ane-caustics${html} style="min-height:520px">\n    <h1>Dive in.</h1>\n  </ane-caustics>\n</template>`,
      'JS API': `import 'ai-native-effects/caustics';\n\nconst pool = document.querySelector('ane-caustics');\n// Splash where something lands (element CSS px), e.g. a dropped file or a new message.\npool.drop(240, 160, 1.5);\npool.setAttribute('rain', '8');   // a passing shower\nconsole.log(pool.rippling);       // true while the rings spread`,
    };
  },
});

document.getElementById('splash')!.addEventListener('click', () => {
  el.drop(el.clientWidth * 0.55, el.clientHeight * 0.45, 1.6);
});
shower.addEventListener('click', () => {
  const on = shower.getAttribute('aria-pressed') !== 'true';
  playground.set('rain', on ? 12 : 0);
});

window.setInterval(() => {
  state.textContent = !el.webgl ? 'still (no WebGL)' : el.rippling ? 'rippling' : el.reducedMotion ? 'still (reduced motion)' : 'swell';
}, 250);
