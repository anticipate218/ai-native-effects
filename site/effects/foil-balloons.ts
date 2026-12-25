import '../shared/debug';
import '../../src/effects/foil-balloons';
import type { FoilBalloonsElement } from '../../src/effects/foil-balloons';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as FoilBalloonsElement;
const viewport = document.getElementById('viewport')!;
const state = document.getElementById('state')!;
const air = document.getElementById('air') as HTMLButtonElement;
const text = document.getElementById('text') as HTMLInputElement;

const COLORS: Record<string, string> = {
  gold: 'gold',
  silver: 'silver',
  'rose gold': 'rose',
  champagne: 'champagne',
  sapphire: 'sapphire',
  ruby: 'ruby',
  emerald: 'emerald',
  onyx: 'onyx',
  holographic: 'holo',
  'party mix': 'gold, rose, sapphire, champagne',
};

const ROOMS: Record<string, string> = { plum: '#2b1d45', cherry: '#5a1422', cream: '#efe4d4' };

const playground = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: { color: 'gold', ribbon: 'match', ambient: '#2b1d45', float: '1', crinkle: '1', shadow: '0.3', gap: '5', speed: '1', motion: 'auto' },
  controls: [
    { type: 'select', attr: 'color', label: 'Foil', options: Object.keys(COLORS), value: 'gold' },
    { type: 'segmented', attr: 'room', label: 'Room', options: Object.keys(ROOMS), value: 'plum' },
    { type: 'select', attr: 'ribbon', label: 'Ribbon', options: ['match', 'white', '#e0364f', 'none'], value: 'match' },
    { type: 'range', attr: 'float', label: 'Drift', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'crinkle', label: 'Crinkle', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'shadow', label: 'Shadow', min: 0, max: 1, step: 0.05, value: 0.3, unit: '' },
    { type: 'range', attr: 'gap', label: 'Spacing', min: -10, max: 30, step: 1, value: 5, unit: '' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  // The menus show friendly names; the element gets the values. "room" is the page, mirrored into `ambient`.
  onChange: (attr, value) => {
    if (attr === 'color' && value && COLORS[value]) el.setAttribute('color', COLORS[value]);
    if (attr === 'room' && value) {
      el.removeAttribute('room');
      viewport.dataset.room = value;
      if (value === 'plum') el.removeAttribute('ambient');
      else el.setAttribute('ambient', ROOMS[value]!);
    }
  },
  snippets: (attrs) => {
    const named: Record<string, string> = { text: text.value || '2027', ...attrs };
    if (named.color && COLORS[named.color]) named.color = COLORS[named.color]!;
    if (named.room) {
      if (named.room !== 'plum') named.ambient = ROOMS[named.room]!;
      delete named.room;
    }
    const html = attrString(named);
    return {
      HTML: `<script type="module" src="${CDN}/effects/foil-balloons.js"></script>\n\n<ane-foil-balloons${html}></ane-foil-balloons>`,
      React: `import 'ai-native-effects/foil-balloons';\n\nexport function Hero() {\n  return <ane-foil-balloons${html} />;\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/foil-balloons';\n</script>\n\n<template>\n  <ane-foil-balloons${html} />\n</template>`,
      'JS API': `import 'ai-native-effects/foil-balloons';\n\nconst party = document.querySelector('ane-foil-balloons');\nparty.deflate();                      // flat, one after another\nsetTimeout(() => party.inflate(), 1500);\nparty.poke(0);                        // dent the first balloon\nparty.setAttribute('text', '2028');   // only the changed one puffs up again\nparty.addEventListener('ane-foil-balloons-change', (e) => console.log(e.detail.state));`,
    };
  },
});

const setText = (value: string): void => {
  if (text.value !== value) text.value = value;
  el.setAttribute('text', value);
  playground.refresh();
};
text.addEventListener('input', () => setText(text.value));
document.querySelectorAll<HTMLButtonElement>('[data-text]').forEach((button) => button.addEventListener('click', () => setText(button.dataset.text!)));

const syncAir = (): void => {
  air.textContent = el.getAttribute('inflate') === '0' ? 'Blow them up' : 'Let the air out';
};
air.addEventListener('click', () => {
  el.toggle();
  syncAir();
});
document.getElementById('poke')!.addEventListener('click', () => el.poke());

window.setInterval(() => {
  state.textContent = `${el.balloons.length} · ${el.state} · ${Math.round(el.inflation * 100)}% air${el.reducedMotion ? ' · reduced motion' : ''}`;
}, 250);
