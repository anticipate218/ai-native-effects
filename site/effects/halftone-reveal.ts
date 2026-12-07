import '../shared/debug';
import '../../src/effects/halftone-reveal';
import type { HalftoneRevealElement } from '../../src/effects/halftone-reveal';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground, type Playground } from '../shared/playground';

const el = document.getElementById('effect') as HalftoneRevealElement;
const viewport = document.getElementById('viewport')!;
const log = document.getElementById('event-log');

el.addEventListener('ane-halftone-complete', (e) => {
  if (log) log.innerHTML = `<code>ane-halftone-complete</code> · ink ${e.detail.ink}`;
});
document.getElementById('replay')?.addEventListener('click', () => {
  el.replay();
  // Bring the effect into view so the replay is actually seen
  // (on phones the button sits far below the preview).
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
});

/** Attributes that change the look enough that the reveal should start over. */
const RESTART = new Set(['ink', 'shape', 'cell', 'angle', 'duration', 'delay']);

let pg: Playground | undefined;

pg = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    ink: 'mono',
    shape: 'dot',
    cell: '10',
    angle: '45',
    softness: '0.15',
    color: '#16161a',
    accent: '#ff4f7b',
    duration: '2600',
    delay: '400',
    radius: '120',
    speed: '1',
    motion: 'auto',
  },
  controls: [
    { type: 'segmented', attr: 'ink', label: 'Ink', options: ['mono', 'duotone', 'color', 'cmyk'], value: 'mono' },
    { type: 'segmented', attr: 'shape', label: 'Shape', options: ['dot', 'line', 'square'], value: 'dot' },
    { type: 'range', attr: 'cell', label: 'Cell (px)', min: 3, max: 40, step: 1, value: 10, unit: '' },
    { type: 'range', attr: 'angle', label: 'Screen angle (degrees)', min: 0, max: 90, step: 1, value: 45, unit: '' },
    { type: 'range', attr: 'softness', label: 'Dot softness', min: 0, max: 1, step: 0.05, value: 0.15, unit: '' },
    { type: 'color', attr: 'color', label: 'Ink colour', value: '#16161a' },
    { type: 'color', attr: 'accent', label: 'Duotone paper', value: '#ff4f7b' },
    { type: 'range', attr: 'duration', label: 'Duration (ms)', min: 400, max: 8000, step: 100, value: 2600, unit: '' },
    { type: 'range', attr: 'delay', label: 'Delay (ms)', min: 0, max: 3000, step: 100, value: 400, unit: '' },
    { type: 'toggle', attr: 'loop', label: 'Loop', value: true },
    { type: 'toggle', attr: 'hover', label: 'Hover spotlight', value: true },
    { type: 'range', attr: 'radius', label: 'Hover radius (px)', min: 20, max: 400, step: 10, value: 120, unit: '' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  onChange: (attr, value) => {
    // The component's angle default depends on the ink (cmyk screens start at 0°), so follow it.
    if (attr === 'ink') pg?.set('angle', value === 'cmyk' ? 0 : 45);
    if (RESTART.has(attr)) el.replay();
  },
  snippets: (attrs) => {
    const html = attrString(attrs);
    const img = ' src="/images/harbour.jpg" alt="A harbour at dawn"';
    return {
      HTML: `<script type="module" src="${CDN}/effects/halftone-reveal.js"></script>\n\n<ane-halftone-reveal${img}${html}></ane-halftone-reveal>`,
      React: `import 'ai-native-effects/halftone-reveal';\n\nexport function Hero() {\n  return <ane-halftone-reveal${img}${html} />;\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/halftone-reveal';\n</script>\n\n<template>\n  <ane-halftone-reveal${img}${html} />\n</template>`,
      'JS API': `import 'ai-native-effects/halftone-reveal';\n\nconst reveal = document.querySelector('ane-halftone-reveal');\n// Drive it yourself, e.g. from scroll or generation progress (0..1):\nreveal.progress = 0.4;\nreveal.progress = null;   // back to autoplay\nreveal.replay();          // restart the autoplay\nreveal.addEventListener('ane-halftone-complete', (e) => console.log(e.detail.ink));`,
    };
  },
});

document.querySelectorAll<HTMLButtonElement>('.viewport-tools button[data-bg]').forEach((button) => {
  button.addEventListener('click', () => {
    viewport.dataset.bg = button.dataset.bg;
    document.querySelectorAll('.viewport-tools button[data-bg]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  });
});
