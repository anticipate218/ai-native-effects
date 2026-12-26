import '../shared/debug';
import '../../src/effects/snow-globe';
import type { SnowGlobeElement } from '../../src/effects/snow-globe';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as SnowGlobeElement;
const viewport = document.getElementById('viewport')!;
const state = document.getElementById('state')!;
const figure = document.getElementById('figure') as HTMLInputElement;
const plate = document.getElementById('plate') as HTMLInputElement;

/** A small drawn picture, so the `src` attribute can be tried without uploading anything. */
const ROCKET = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300"><path d="M120 8c46 34 62 92 56 176H64C58 100 74 42 120 8z" fill="#f4f1ea"/><path d="M120 8c22 16 37 39 46 66H74C83 47 98 24 120 8z" fill="#e4553f"/><circle cx="120" cy="122" r="27" fill="#2d5f9e" stroke="#c9ccd6" stroke-width="10"/><path d="M64 140 24 214v34l42-30zM176 140l40 74v34l-42-30z" fill="#e4553f"/><path d="M76 188h88l-12 30H88z" fill="#8d93a6"/><path d="M96 222c4 38 14 56 24 72 10-16 20-34 24-72z" fill="#ffb13d"/><path d="M108 224c2 20 7 32 12 42 5-10 10-22 12-42z" fill="#ffe9a6"/></svg>',
)}`;

const playground = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: { scene: 'cabin', base: 'walnut', flakes: '900', glitter: '0.07', ambient: '0.6', settle: '7', sky: '#23447a', glow: '#ffb252', snow: '#ffffff', size: '360px', speed: '1', motion: 'auto' },
  controls: [
    { type: 'segmented', attr: 'scene', label: 'Scene', options: ['cabin', 'tree', 'pines'], value: 'cabin' },
    { type: 'segmented', attr: 'base', label: 'Base', options: ['walnut', 'oak', 'ivory', 'onyx'], value: 'walnut' },
    { type: 'segmented', attr: 'room', label: 'Room', options: ['night', 'paper'], value: 'night' },
    { type: 'range', attr: 'flakes', label: 'Flakes', min: 100, max: 2000, step: 50, value: 900, unit: '' },
    { type: 'range', attr: 'glitter', label: 'Glitter', min: 0, max: 1, step: 0.01, value: 0.07, unit: '' },
    { type: 'range', attr: 'ambient', label: 'Still drifting', min: 0, max: 1, step: 0.05, value: 0.6, unit: '' },
    { type: 'range', attr: 'settle', label: 'Settle time (seconds)', min: 2, max: 20, step: 0.5, value: 7, unit: '' },
    { type: 'color', attr: 'sky', label: 'Sky', value: '#23447a' },
    { type: 'color', attr: 'glow', label: 'Windows and lamp', value: '#ffb252' },
    { type: 'color', attr: 'snow', label: 'Snow', value: '#ffffff' },
    { type: 'range', attr: 'size', label: 'Width', min: 260, max: 520, step: 10, value: 400, unit: 'px' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  onChange: (attr, value) => {
    // "room" is the page behind the globe, not an attribute of it.
    if (attr === 'room' && value) {
      el.removeAttribute('room');
      viewport.dataset.room = value;
    }
    if (attr === 'scene') {
      // Picking a scene clears anything standing in front of it.
      el.removeAttribute('figure');
      el.removeAttribute('src');
      figure.value = '';
    }
  },
  snippets: (attrs) => {
    const named: Record<string, string> = { ...attrs };
    delete named.room;
    if (figure.value.trim()) named.figure = figure.value;
    if (el.getAttribute('src')) named.src = '/your-picture.png';
    named.plate = plate.value;
    const html = attrString(named);
    return {
      HTML: `<script type="module" src="${CDN}/effects/snow-globe.js"></script>\n\n<ane-snow-globe${html}></ane-snow-globe>`,
      React: `import 'ai-native-effects/snow-globe';\n\nexport function Keepsake() {\n  return <ane-snow-globe${html} />;\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/snow-globe';\n</script>\n\n<template>\n  <ane-snow-globe${html} />\n</template>`,
      'JS API': `import 'ai-native-effects/snow-globe';\n\nconst globe = document.querySelector('ane-snow-globe');\nglobe.shake();                         // or globe.shake(0.4) for a nudge\nglobe.addEventListener('ane-snow-globe-settle', () => console.log('all snow at rest'));\nglobe.setAttribute('figure', '2027');  // golden numbers inside\nglobe.calm();                          // put the snow back at once`,
    };
  },
});

const setFigure = (value: string): void => {
  if (figure.value !== value) figure.value = value;
  el.removeAttribute('src');
  if (value.trim()) el.setAttribute('figure', value);
  else el.removeAttribute('figure');
  playground.refresh();
};
figure.addEventListener('input', () => setFigure(figure.value));
document.querySelectorAll<HTMLButtonElement>('[data-figure]').forEach((button) => button.addEventListener('click', () => setFigure(button.dataset.figure!)));
document.getElementById('picture')!.addEventListener('click', () => {
  figure.value = '';
  el.removeAttribute('figure');
  el.setAttribute('src', ROCKET);
  playground.refresh();
});
plate.addEventListener('input', () => {
  el.setAttribute('plate', plate.value);
  playground.refresh();
});
document.getElementById('shake')!.addEventListener('click', () => el.shake());
document.getElementById('calm')!.addEventListener('click', () => el.calm());

window.setInterval(() => {
  const air = el.airborne;
  state.textContent = `${el.settled ? 'settled' : `${air} flakes in the water`}${el.reducedMotion ? ' · reduced motion' : ''}`;
}, 250);
