# Bookshelf (`<ane-bookshelf>`)

A row of real 3D books standing on a wooden shelf, built from plain DOM and CSS 3D transforms. Hover nudges a book forward. A click (or Enter) hooks it off the shelf by the top of its spine: it slides out, the neighbour tips into the gap and comes to rest against the next book, and the book turns its cover to you, grows and swings open on its first page. That page is your own HTML, so links, buttons and forms just work. Escape, the close button or a click beside the book puts it back, and the neighbour is pushed upright as it slides home.

![Bookshelf preview](../../site/public/media/bookshelf.gif)

- **Live playground**: https://anticipate218.github.io/ai-native-effects/effects/bookshelf.html
- **Series**: UI FX
- **Since**: v0.28.0
- [中文文档](../zh-CN/effects/bookshelf.md)

## When to use it

- A bookshop's staff picks, a publisher's catalogue, a reading list or a library: each book opens on its blurb, price and "Add to bag".
- A portfolio or case-study index where every project is a volume with its own spine and cover.
- Courses, docs or annual reports presented as a set of volumes.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/bookshelf.js"></script>

<ane-bookshelf label="Staff picks" plate="Marginalia">
  <article data-title="Salt & Ember" data-author="Kofi Adebayo" data-color="#1f4a3c" data-style="leather">
    <h3>Salt & Ember</h3>
    <p>A cook's journey along the coast in forty recipes.</p>
    <a href="/books/salt-and-ember">Read more</a>
  </article>
  <article data-title="Small Hours" data-author="Theo Marchetti" data-color="#d39b3c" data-style="jacket">
    <h3>Small Hours</h3>
    <p>Night-shift Milan, a radio host and the callers who keep her company.</p>
  </article>
  <!-- … one element per book -->
</ane-bookshelf>
```

Or via ES module import:

```ts
import 'ai-native-effects/bookshelf';

const shelf = document.querySelector('ane-bookshelf')!;
shelf.addEventListener('ane-bookshelf-change', (e) => {
  if (e.detail.state === 'open') analytics.track('book_opened', { index: e.detail.index });
});
shelf.open(1); // take the second book down
```

## Books

Every child element is one book. Its `data-*` attributes dress the spine and cover; the element itself is shown on the first page when the book is open (style it like any other content; the page is about two thirds as wide as it is tall).

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `data-title` | text | first heading | Set on the spine (one or two lines, shrunk to fit) and the cover. |
| `data-author` | text | none | The spine prints the surname when it fits; the cover prints the full name. |
| `data-color` | CSS colour | from `seed` | Cloth, leather, jacket or paper colour. |
| `data-ink` | CSS colour | auto | Lettering colour. Default: gold foil on dark cloth and leather, dark ink on light colours, cream on dark jackets. |
| `data-style` | `cloth` · `leather` · `jacket` · `paper` | from `seed` | Binding: foil-stamped cloth with rules, leather with raised bands, a two-tone dust jacket, or a paperback. |
| `data-motif` | `sun` · `moon` · `waves` · `peaks` · `rings` · `star` | from `seed` | Emblem on the cover (drawn in CSS). |
| `data-cover` | image URL | none | An image used as the front cover instead. |
| `data-width` | px | from `seed` | Spine thickness. |
| `data-height` | `0.6`–`1` | from `seed` | Height relative to `book-height`. |

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `book-height` | px | half the element's height | Height of the tallest books. The row shrinks to fit narrow screens. |
| `open-scale` | `1`–`3` | `1.5` | How much an open book is enlarged; capped so the spread (on narrow screens, the right-hand page) fits. |
| `duration` | `200`–`8000` ms | `1500` | Time to take a book out and open it. Putting it back takes about 15% less. |
| `tilt` | `0`–`30` | `9` | Camera look-down in degrees (shows the page edges on top of the books). |
| `parallax` | `0`–`1` | `0.5` | How much the shelf turns towards the pointer. |
| `lean` | `on` · `off` | `on` | A neighbour tips into the gap left by the open book. |
| `bookends` | `on` · `off` | `on` | Cast-iron bookends at both ends of the row. |
| `plate` | text | none | Name printed on an "Ex libris" bookplate inside every front cover. |
| `wall`, `wood`, `foil` | CSS colours | `#1c2a24`, `#6e4529`, `#e2bf6e` | Theme colours; shorthands for `--ane-shelf-wall`, `--ane-shelf-wood`, `--ane-shelf-foil`. |
| `open` | index | none | Opens that book (without animation when present in the markup). An input: the element does not write it back. |
| `label` | text | `Bookshelf` | Accessible name of the list of books. |
| `seed` | integer | `3` | Seed for the look of books without their own `data-*`. |
| `size` | CSS length | `440px` | Height (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Time scale. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

CSS custom properties: `--ane-shelf-wall`, `--ane-shelf-wood`, `--ane-shelf-foil`, `--ane-shelf-paper` (page colour), `--ane-shelf-text` (page text), `--ane-shelf-focus` (focus ring on spines), `--ane-shelf-serif`, `--ane-shelf-sans`. Set `background` on the element to replace the lamp-lit wall.

## JavaScript API & events

- `open(index)` takes a book down and opens it (closing another one first); `close()` puts it back; `toggle(index)`.
- `state`: `closed` · `opening` · `open` · `closing`; `openIndex` (the book that is out, or `-1`); `progress` (0 on the shelf → 1 open); `books` (the child elements); `leans` (each book's tilt in radians).
- `ane-bookshelf-change`: `detail: { index, state }` when a book starts or finishes opening (`opening`, `open`) or closing (`closing`, `closed`).

## How it works

- **One path, two directions.** A single progress value drives the whole move, in overlapping phases so it never stops between them: hook the spine (the book tips forward about its bottom edge), slide out, then lift, turn the cover to the viewer and grow, then swing the cover open with a small settle. Closing runs the same path backwards, a little quicker.
- **Real geometry.** Each book is a box of CSS planes (spine, page block on top, fore-edge, back cover, a hinged front board with an endpaper inside, and the first page). The row, the shelf plank, the shadowed back of the bookcase and the bookends live in one `preserve-3d` world under a perspective camera that looks slightly down; each face is shaded from its normal against a lamp up and to the left, and the shading follows the book as it turns.
- **A physical lean.** When the book is clear of the shelf, its neighbour falls like a rigid rod about its bottom corner and stops where its top corner meets the next book, or where its side meets a shorter neighbour's top corner (a bookend), with a dull bounce. The returning book pushes it upright.
- **Sharp text in 3D.** Chrome rasterises a 3D layer at its own CSS scale, so magnifying a small book would blur its page. Books are therefore built at their open size and shrunk onto the shelf: the open page is drawn 1:1.
- **Typesetting spines.** Titles are measured and set on one line, on two lines on thick spines, or shrunk to fit; the surname shrinks into its band or is left off. Nothing is cut short with an ellipsis.

## Accessibility

- The shelf is a labelled list. Each spine is a real `<button>` named by its title and author, with `aria-expanded` and `aria-controls` pointing at its page; one spine is in the tab order and the arrow keys, Home and End move along the shelf.
- Opening moves focus into the page (a labelled group) when the book was opened from the keyboard or while focus was in the shelf; Escape or the close button puts the book back and returns focus to its spine. Closed pages are hidden from assistive technology.
- Reduced motion: books open and close at once, nothing nudges on hover, and the shelf does not follow the pointer.

## Performance

- Plain DOM and CSS transforms, no canvas per frame: the moving book updates a handful of transforms and shading variables; idle shelves do no work. Text is real text (selectable, translatable, searchable).
- Textures (bookcloth weave and wood grain) are drawn once per page into small canvases and shared.

## Credits

Inspired by bookshelf portfolio pages in public galleries such as motionsites.ai (direction only). Original implementation; see [CREDITS](../CREDITS.md).
