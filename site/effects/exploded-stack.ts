import '../shared/debug';
import '../../src/effects/exploded-stack';
import type { ExplodedStackElement } from '../../src/effects/exploded-stack';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';
import { DASHBOARD_CSS, dashboardLayers } from '../scenes/exploded-stack';

const el = document.getElementById('effect') as ExplodedStackElement;
const viewport = document.getElementById('viewport')!;
const log = document.getElementById('event-log')!;
const toggle = document.getElementById('toggle') as HTMLButtonElement;
const inspect = document.getElementById('inspect') as HTMLButtonElement;

const style = document.createElement('style');
style.textContent = DASHBOARD_CSS;
document.head.append(style);
el.innerHTML = dashboardLayers();

const names = (): string[] => el.layers.map((layer) => layer.dataset.label ?? '');
const sync = (): void => {
  toggle.setAttribute('aria-pressed', String(el.hasAttribute('exploded')));
  inspect.setAttribute('aria-pressed', String(el.inspected === 1));
};
el.addEventListener('ane-stack-change', (e) => {
  log.innerHTML = `<code>ane-stack-change</code> · ${e.detail.exploded ? 'exploded' : 'collapsed'}`;
  sync();
});
el.addEventListener('ane-stack-inspect', (e) => {
  const name = names()[e.detail.index];
  log.innerHTML = `<code>ane-stack-inspect</code> · ${name ? `layer ${e.detail.index + 1}: ${name}` : 'none'}`;
  sync();
});
toggle.addEventListener('click', () => {
  void el.toggle();
  sync();
});
inspect.addEventListener('click', () => {
  if (el.inspected === 1) el.inspect(-1);
  else {
    void el.explode();
    el.inspect(1);
  }
  sync();
});

mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: {
    trigger: 'hover', callouts: 'right', floor: 'grid', gap: '80', tilt: '52', twist: '-30', perspective: '1800', parallax: '6',
    stagger: '0.1', sheets: '1', accent: '#8b7bff', speed: '1', motion: 'auto',
  },
  controls: [
    { type: 'segmented', attr: 'trigger', label: 'Trigger', options: ['hover', 'scroll', 'manual'], value: 'hover' },
    { type: 'range', attr: 'gap', label: 'Gap (px)', min: 0, max: 160, step: 2, value: 80, unit: '' },
    { type: 'range', attr: 'tilt', label: 'Tilt (degrees)', min: 0, max: 80, step: 1, value: 52, unit: '' },
    { type: 'range', attr: 'twist', label: 'Twist (degrees)', min: -60, max: 60, step: 1, value: -30, unit: '' },
    { type: 'range', attr: 'perspective', label: 'Perspective', min: 600, max: 4000, step: 50, value: 1800, unit: '' },
    { type: 'range', attr: 'parallax', label: 'Pointer parallax (degrees)', min: 0, max: 16, step: 1, value: 6, unit: '' },
    { type: 'range', attr: 'stagger', label: 'Stagger', min: 0, max: 0.2, step: 0.01, value: 0.1, unit: '' },
    { type: 'range', attr: 'sheets', label: 'Glass sheets', min: 0, max: 1, step: 0.05, value: 1, unit: '' },
    { type: 'segmented', attr: 'callouts', label: 'Callouts', options: ['right', 'left', 'none'], value: 'right' },
    { type: 'segmented', attr: 'floor', label: 'Floor', options: ['grid', 'shadow', 'none'], value: 'grid' },
    { type: 'color', attr: 'accent', label: 'Accent', value: '#8b7bff' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0, max: 3, step: 0.1, value: 1, unit: '' },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  onChange: (attr, value) => {
    // The demo's anchors point at pieces on the right of each layer; with left callouts use the default
    // anchor (the corner nearest the callouts) so leader lines never cross the stack.
    if (attr === 'callouts') {
      for (const layer of el.layers) {
        if (value === 'left') {
          if (layer.dataset.anchor) layer.dataset.anchorRight = layer.dataset.anchor;
          delete layer.dataset.anchor;
        } else if (layer.dataset.anchorRight) layer.dataset.anchor = layer.dataset.anchorRight;
      }
    }
    sync();
  },
  snippets: (attrs) => {
    const html = attrString({ 'layer-width': '420', 'layer-height': '272', ...attrs });
    const layers = `  <div data-label="App shell" data-note="Frame · sidebar · grid">…</div>\n  <div data-label="Data" data-note="Live area chart">…</div>\n  <div data-label="Metrics" data-anchor="0.97 0.24">…</div>\n  <div data-label="Overlay">…</div>`;
    return {
      HTML: `<script type="module" src="${CDN}/effects/exploded-stack.js"></script>\n\n<!-- One child per layer, bottom first; each fills the layer box. -->\n<ane-exploded-stack${html}>\n${layers}\n</ane-exploded-stack>`,
      React: `import 'ai-native-effects/exploded-stack';\n\nexport function Anatomy() {\n  return (\n    <ane-exploded-stack${html}>\n      <div data-label="App shell"><Shell /></div>\n      <div data-label="Data"><Chart /></div>\n      <div data-label="Metrics"><Tiles /></div>\n      <div data-label="Overlay"><Toasts /></div>\n    </ane-exploded-stack>\n  );\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/exploded-stack';\n</script>\n\n<template>\n  <ane-exploded-stack${html}>\n    <div data-label="App shell"><Shell /></div>\n    <div data-label="Data"><Chart /></div>\n    <div data-label="Metrics"><Tiles /></div>\n    <div data-label="Overlay"><Toasts /></div>\n  </ane-exploded-stack>\n</template>`,
      'JS API': `import 'ai-native-effects/exploded-stack';\n\nconst stack = document.querySelector('ane-exploded-stack');\nawait stack.explode();         // or collapse(), toggle(), stack.progress = 0.5\nstack.inspect(1);              // lift and outline layer 2, dim the rest\nstack.addEventListener('ane-stack-change', (e) => console.log(e.detail.exploded));`,
    };
  },
});

document.querySelectorAll<HTMLButtonElement>('.viewport-tools button').forEach((button) => {
  button.addEventListener('click', () => {
    viewport.dataset.bg = button.dataset.bg;
    document.querySelectorAll('.viewport-tools button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  });
});
