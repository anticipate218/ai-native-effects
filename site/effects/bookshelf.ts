import '../shared/debug';
import '../../src/effects/bookshelf';
import type { BookshelfElement } from '../../src/effects/bookshelf';
import { CDN } from '../shared/meta';
import { attrString, mountPlayground } from '../shared/playground';
import { BOOK_CSS, BOOKS, bindShop, bookHTML } from '../scenes/bookshelf';

const el = document.getElementById('effect') as BookshelfElement;
const log = document.getElementById('event-log')!;

const style = document.createElement('style');
style.textContent = BOOK_CSS;
document.head.append(style);
el.innerHTML = bookHTML();
bindShop(document);

el.addEventListener('ane-bookshelf-change', (e) => {
  const book = BOOKS[e.detail.index];
  log.innerHTML = `<code>ane-bookshelf-change</code> · ${e.detail.state} · <strong>${book?.title ?? e.detail.index}</strong>`;
});
document.getElementById('surprise')!.addEventListener('click', () => {
  const others = BOOKS.map((_, i) => i).filter((i) => i !== el.openIndex);
  el.open(others[Math.floor(Math.random() * others.length)]!);
});
document.getElementById('close')!.addEventListener('click', () => el.close());

mountPlayground({
  element: el,
  controlsHost: document.getElementById('controls')!,
  codeHost: document.getElementById('code')!,
  defaults: { 'book-height': '', 'open-scale': '1.5', duration: '1500', tilt: '9', parallax: '0.5', lean: 'on', bookends: 'on', wall: '#1c2a24', wood: '#6e4529', foil: '#e2bf6e', speed: '1', motion: 'auto' },
  controls: [
    { type: 'range', attr: 'book-height', label: 'Book height (px)', min: 120, max: 300, step: 5, value: 230, unit: '' },
    { type: 'range', attr: 'open-scale', label: 'Open book scale', min: 1, max: 2.5, step: 0.05, value: 1.5, unit: '' },
    { type: 'range', attr: 'duration', label: 'Take out and open (ms)', min: 500, max: 4000, step: 100, value: 1500, unit: '' },
    { type: 'range', attr: 'tilt', label: 'Camera tilt (degrees)', min: 0, max: 20, step: 1, value: 9, unit: '' },
    { type: 'range', attr: 'parallax', label: 'Pointer parallax', min: 0, max: 1, step: 0.05, value: 0.5, unit: '' },
    { type: 'segmented', attr: 'lean', label: 'Neighbours lean', options: ['on', 'off'], value: 'on' },
    { type: 'segmented', attr: 'bookends', label: 'Bookends', options: ['on', 'off'], value: 'on' },
    { type: 'color', attr: 'wall', label: 'Wall', value: '#1c2a24' },
    { type: 'color', attr: 'wood', label: 'Shelf wood', value: '#6e4529' },
    { type: 'color', attr: 'foil', label: 'Foil', value: '#e2bf6e' },
    { type: 'range', attr: 'speed', label: 'Speed', min: 0.2, max: 2, step: 0.1, value: 1, unit: '' },
    { type: 'select', attr: 'motion', label: 'Motion', options: ['auto', 'reduce', 'full'], value: 'auto' },
  ],
  snippets: (attrs) => {
    const html = attrString(attrs);
    const books = `  <article data-title="Salt & Ember" data-author="Kofi Adebayo" data-color="#1f4a3c" data-style="leather">\n    <h3>Salt & Ember</h3>\n    <p>A cook's journey along the coast in forty recipes.</p>\n    <a href="/books/salt-and-ember">Read more</a>\n  </article>\n  <!-- … one element per book -->`;
    return {
      HTML: `<script type="module" src="${CDN}/effects/bookshelf.js"></script>\n\n<ane-bookshelf${html} label="Staff picks">\n${books}\n</ane-bookshelf>`,
      React: `import 'ai-native-effects/bookshelf';\n\nexport function Shelf({ books }: { books: Book[] }) {\n  return (\n    <ane-bookshelf${html} label="Staff picks">\n      {books.map((b) => (\n        <article key={b.id} data-title={b.title} data-author={b.author} data-color={b.color}>\n          <h3>{b.title}</h3>\n          <p>{b.blurb}</p>\n        </article>\n      ))}\n    </ane-bookshelf>\n  );\n}`,
      Vue: `<script setup lang="ts">\nimport 'ai-native-effects/bookshelf';\ndefineProps<{ books: Book[] }>();\n</script>\n\n<template>\n  <ane-bookshelf${html} label="Staff picks">\n    <article v-for="b in books" :key="b.id" :data-title="b.title" :data-author="b.author" :data-color="b.color">\n      <h3>{{ b.title }}</h3>\n      <p>{{ b.blurb }}</p>\n    </article>\n  </ane-bookshelf>\n</template>`,
      'JS API': `import 'ai-native-effects/bookshelf';\n\nconst shelf = document.querySelector('ane-bookshelf');\nshelf.addEventListener('ane-bookshelf-change', (e) => console.log(e.detail.index, e.detail.state));\nshelf.open(3);        // take the fourth book down and open it\nshelf.close();        // put it back`,
    };
  },
});
