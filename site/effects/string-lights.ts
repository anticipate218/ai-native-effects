import '../shared/debug';
import '../../src/effects/string-lights';
import type { StringLightsElement } from '../../src/effects/string-lights';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';

const el = document.getElementById('effect') as StringLightsElement;
const state = document.getElementById('state')!;
const power = document.getElementById('power') as HTMLButtonElement;

const PALETTES: Record<string, string> = {
  warm: '#ffb35c',
  candle: '#ff9a3c',
  'soft white': '#ffe2b8',
  multicolour: '#ff5a5f, #ffc93c, #3ddc84, #4cc9f0, #c77dff',
  'red and gold': '#ff4d4d, #ffc46b',
  icicle: '#cfe8ff',
};

let ready = false;
const playground = mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    layout: 'canopy', bulb: 'globe', color: '#ffb35c', strings: '4', sag: '1', focus: '0', blur: '1', glow: '1', sway: '1',
    pattern: 'steady', power: 'on', speed: '1', motion: 'auto',
  },
  controls: [
    { type: 'segmented', attr: 'layout', label: 'Layout', options: ['canopy', 'curtain'], value: 'canopy' },
    { type: 'segmented', attr: 'bulb', label: 'Bulbs', options: ['globe', 'edison', 'fairy'], value: 'globe' },
    { type: 'select', attr: 'color', label: 'Colour', options: Object.keys(PALETTES), value: 'warm' },
    { type: 'select', attr: 'pattern', label: 'Pattern', options: ['steady', 'twinkle', 'chase', 'wave'], value: 'steady' },
    { type: 'range', attr: 'focus', label: 'Focus (near → far)', min: 0, max: 1, step: 0.01, value: 0, unit: '' },
    { type: 'range', attr: 'blur', label: 'Bokeh', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'glow', label: 'Glow', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'sway', label: 'Breeze', min: 0, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'sag', label: 'Sag', min: 0.2, max: 2, step: 0.05, value: 1, unit: '' },
    { type: 'range', attr: 'strings', label: 'Strings (canopy)', min: 1, max: 8, step: 1, value: 4, unit: '' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1 },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  // The colour menu shows palette names; the element gets the colours.
  onChange: (attr, value) => {
    if (attr === 'color' && value && PALETTES[value]) el.setAttribute('color', PALETTES[value]);
    if (attr === 'layout' && ready) {
      // A curtain is a few dozen strands of fairy lights (the element picks the count for its width).
      playground.set('bulb', value === 'curtain' ? 'fairy' : 'globe');
      if (value === 'curtain') el.removeAttribute('strings');
      else playground.set('strings', 4);
    }
    if (attr === 'strings' && ready && el.getAttribute('layout') === 'curtain') el.removeAttribute('strings');
  },
  snippets: (attrs) => {
    const named = { ...attrs };
    if (named.color && PALETTES[named.color]) named.color = PALETTES[named.color]!;
    if (named.layout === 'curtain') {
      delete named.strings;
      if (named.bulb === 'fairy') delete named.bulb;
    }
    const html = attrString(named);
    return {
      HTML: `<script type="module" src="${CDN}/effects/string-lights.js"></script>\n\n<ane-string-lights${html} style="min-height:560px">\n  <h1>Meet me under the lights.</h1>\n</ane-string-lights>`,
      React: `import 'ai-native-effects/string-lights';\n\nexport function Hero() {\n  return (\n    <ane-string-lights${html} style={{ minHeight: 560 }}>\n      <h1>Meet me under the lights.</h1>\n    </ane-string-lights>\n  );\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/string-lights';\n</script>\n\n<template>\n  <ane-string-lights${html} style="min-height:560px">\n    <h1>Meet me under the lights.</h1>\n  </ane-string-lights>\n</template>`,
      'JS API': `import 'ai-native-effects/string-lights';\n\nconst lights = document.querySelector('ane-string-lights');\nlights.switchOff();                    // filaments cool through red\nsetTimeout(() => lights.switchOn(), 1200); // the current runs along each string\nlights.setAttribute('focus', '1');     // rack focus to the far strings\nlights.pluck(320, 90, 1.5);            // flick the string nearest to (320, 90)\nlights.addEventListener('ane-string-lights-change', (e) => console.log(e.detail.power));`,
    };
  },
});

ready = true;

const syncPower = (): void => {
  const on = el.power === 'on';
  power.setAttribute('aria-pressed', String(on));
  power.textContent = on ? 'Lights on' : 'Lights off';
};
el.addEventListener('ane-string-lights-change', syncPower);
power.addEventListener('click', () => {
  el.toggle();
  syncPower();
});
document.getElementById('pluck')!.addEventListener('click', () => {
  el.pluck(undefined, undefined, 1.4);
});
document.getElementById('rack')!.addEventListener('click', () => {
  const far = Number(el.getAttribute('focus') ?? 0) < 0.5;
  playground.set('focus', far ? 1 : 0);
});

window.setInterval(() => {
  const lit = Math.round(el.lit * 100);
  state.textContent = `${el.bulbCount} on ${el.stringCount} strings · ${lit}% lit${el.swinging ? ' · swinging' : ''}${el.reducedMotion ? ' · reduced motion' : ''}`;
}, 250);
