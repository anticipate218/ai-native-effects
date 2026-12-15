import '../shared/debug';
import '../../src/effects/fog-glass';
import type { FogGlassElement } from '../../src/effects/fog-glass';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as FogGlassElement;
const cleared = document.getElementById('cleared')!;
const log = document.getElementById('event-log')!;
const input = document.getElementById('write-text') as HTMLInputElement;

mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: { fog: '0.92', tint: '#cfd9e6', blur: '18', brush: '34', wipe: 'hover', regrow: '7', drips: '0.5', beads: '0.6', color: '#ffb347', accent: '#4fd1ff', speed: '1', motion: 'auto' },
  controls: [
    { type: 'range', attr: 'fog', label: 'Fog', min: 0, max: 1, step: 0.02, value: 0.92, unit: '' },
    { type: 'color', attr: 'tint', label: 'Fog tint', value: '#cfd9e6' },
    { type: 'range', attr: 'blur', label: 'Frost blur', min: 2, max: 60, step: 1, value: 18, unit: '' },
    { type: 'range', attr: 'brush', label: 'Brush', min: 8, max: 120, step: 1, value: 34, unit: '' },
    { type: 'segmented', attr: 'wipe', label: 'Mouse wipes on', options: ['hover', 'drag'], value: 'hover' },
    { type: 'range', attr: 'regrow', label: 'Fog returns after (s)', min: 0, max: 30, step: 0.5, value: 7, unit: '' },
    { type: 'range', attr: 'drips', label: 'Drips', min: 0, max: 1, step: 0.05, value: 0.5, unit: '' },
    { type: 'range', attr: 'beads', label: 'Beads', min: 0, max: 1, step: 0.05, value: 0.6, unit: '' },
    { type: 'color', attr: 'color', label: 'Warm lights', value: '#ffb347' },
    { type: 'color', attr: 'accent', label: 'Cool lights', value: '#4fd1ff' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  snippets: (attrs) => {
    const html = attrString(attrs);
    return {
      HTML: `<script type="module" src="${CDN}/effects/fog-glass.js"></script>\n\n<ane-fog-glass${html} style="min-height:520px">\n  <h1>Cold outside. Warm in here.</h1>\n</ane-fog-glass>`,
      React: `import 'ai-native-effects/fog-glass';\n\nexport function Hero() {\n  return (\n    <ane-fog-glass${html} style={{ minHeight: 520 }}>\n      <h1>Cold outside. Warm in here.</h1>\n    </ane-fog-glass>\n  );\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/fog-glass';\n</script>\n\n<template>\n  <ane-fog-glass${html} style="min-height:520px">\n    <h1>Cold outside. Warm in here.</h1>\n  </ane-fog-glass>\n</template>`,
      'JS API': `import 'ai-native-effects/fog-glass';\n\nconst glass = document.querySelector('ane-fog-glass');\nawait glass.write('hello');                 // a fingertip writes in the fog\nbookButton.addEventListener('click', () => glass.defog());   // demist the pane\nglass.addEventListener('ane-fog-reveal', (e) => console.log(e.detail.cleared));`,
    };
  },
});

document.getElementById('write-form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  void el.write(input.value || 'hello');
});
document.getElementById('defog')!.addEventListener('click', () => void el.defog());
document.getElementById('fogup')!.addEventListener('click', () => void el.fogUp());
el.addEventListener('ane-fog-reveal', (event) => {
  log.innerHTML = `Cleared: <span id="cleared">${Math.round(event.detail.cleared * 100)}</span>% · <code>ane-fog-reveal</code> fired`;
});

// Greet the visitor once the glass is on screen.
let greeted = false;
const greet = new IntersectionObserver((entries) => {
  if (greeted || !entries.some((e) => e.isIntersecting)) return;
  greeted = true;
  greet.disconnect();
  window.setTimeout(() => void el.write('hello', { y: el.clientHeight * 0.36 }), 500);
});
greet.observe(el);

window.setInterval(() => {
  const node = document.getElementById('cleared') ?? cleared;
  node.textContent = String(Math.round(el.cleared * 100));
}, 250);
