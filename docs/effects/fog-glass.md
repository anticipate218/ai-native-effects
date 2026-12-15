# Fog Glass · `<ane-fog-glass>`

<img src="../../site/public/media/fog-glass.gif" width="640" alt="Fog Glass: a winter hotel landing page seen through a fogged-up window at night; the cursor wipes a clear band across the street lights, the word hello is written into the fog and drips run down from the letters, then pressing the call to action demists the whole pane from the bottom up before it fogs up again">

**A hero background seen through a fogged-up window.** Wipe the glass with the pointer or a finger and the scene comes through **sharp**; the fog slowly **condenses back** with a speckled, uneven return. **Beads** of condensation sit in the fog, wiped edges carry a **wet rim** that bends the light, and **drips** gather at the bottom of a wipe and run down in stops and starts, leaving clear trails. **Write** words into the fog with a fingertip, or **demist** the whole pane from the bottom up like a windscreen. Use your own image or the built-in city street at night; your content stays on top.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/fog-glass.html)** · [中文文档](../zh-CN/effects/fog-glass.md)

## Install

```html
<!-- CDN, no build step -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/fog-glass.js"></script>
```

```bash
npm install github:anticipate218/ai-native-effects
```

```ts
import 'ai-native-effects/fog-glass';
```

## Usage

```html
<ane-fog-glass style="min-height: 560px">
  <h1>Cold outside. Warm in here.</h1>
  <button id="book">Book a window seat</button>
</ane-fog-glass>

<!-- Your own photo (served with CORS), a lighter fog, wipes that stay clear -->
<ane-fog-glass src="/img/harbour.jpg" alt="The harbour at night" fog="0.75" regrow="0"></ane-fog-glass>

<!-- Mouse wipes only while pressed; bigger brush, no drips -->
<ane-fog-glass wipe="drag" brush="60" drips="0"></ane-fog-glass>
```

```ts
const glass = document.querySelector('ane-fog-glass')!;
await glass.write('hello');                                   // a fingertip writes in the fog
await glass.write('see you\nsoon', { y: 160, size: 64 });     // two lines, placed and sized
document.querySelector('#book')!.addEventListener('click', () => glass.defog());
glass.addEventListener('ane-fog-reveal', (e) => console.log(`${Math.round(e.detail.cleared * 100)}% clear`));
```

The element is a block that fills its width; give it a height (`min-height`, `size` or your layout). Content you put inside sits on top of the glass, and pointer moves over it still wipe.

## API

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `src`, `alt` | URL, text | procedural city | The scene behind the glass, cover-fitted. Images from another origin need CORS. With `alt` the canvas is announced as an image; without it the glass is decorative. |
| `fog` | `0`–`1` | `0.92` | How milky the fog is (`0` = clear glass). |
| `tint` | colour | `#cfd9e6` | Colour of the fog veil. |
| `blur` | `2`–`60` (CSS px) | `18` | Frost blur. |
| `brush` | `8`–`160` (CSS px) | `34` | Wipe radius. |
| `wipe` | `hover` `drag` | `hover` | Whether a mouse wipes on hover or only while pressed. Touch and pen always wipe while in contact. |
| `regrow` | `0`–`120` (s) | `7` | Time for a wipe to fog over again; `0` keeps wipes clear. |
| `drips`, `beads` | `0`–`1` | `0.5`, `0.6` | How often drips run from wiped edges; condensation beads in the fog. |
| `color`, `accent` | colours | `#ffb347`, `#4fd1ff` | Warm and cool lights of the procedural scene. |
| `threshold` | `0.05`–`1` | `0.5` | Cleared fraction that fires `ane-fog-reveal`. |
| `quality` | `0.3`–`1` | `1` | Render scale (also lowered automatically on slow devices). |
| `speed` | `0`–`5` | `1` | Time scale of regrowth and drips (`0` freezes them; wiping still works). |
| `seed`, `motion`, `size` | | `5`, `auto`, `320px` | Scene seed, reduced motion, minimum height. |

| Member | Description |
| --- | --- |
| `write(text, options?)` | Writes `text` (`\n` for new lines) into the fog like a fingertip, left to right. Options: `x`, `y` (CSS px, default the centre), `size` (font size), `font` (CSS family list, default a handwriting stack), `align`, `duration` (ms). Resolves when written. |
| `defog(ms = 1600)` | Demists the whole pane from the bottom up behind a wavy front. Resolves when clear. |
| `fogUp(ms = 1200)` | Fogs the whole pane up again. Resolves when fogged. |
| `wipeAt(x, y, radius?)`, `wipePath(points, radius?)` | Wipe from your own events, in the element's CSS px (`points` are `[x, y]` pairs). |
| `cleared` | Fraction of the glass that is currently clear, 0–1. |
| `dripCount`, `webgl` | Drips running right now; whether WebGL2 is running. |
| `ane-fog-reveal` | Event when the cleared fraction first reaches `threshold` (re-armed once it falls below half of it). `detail.cleared` holds the fraction. |
| `::part(content)` | The layer that holds your content. |

## How it works

- **A fog field on the GPU.** The glass is a low-resolution density texture (one texel per 2 × 2 CSS px) updated every frame by ping-pong rendering. Wipes are capsules from one pointer sample to the next, with a slightly irregular soft edge. Fog grows back at a rate modulated by static noise, so it returns in speckles rather than as a uniform fade. The increments are far smaller than one 8-bit step per frame, so they are stochastically rounded (dithered) to stay correct on average.
- **Frost and veil.** The scene is a mip-mapped texture. Under fog only scattered light comes through: a jittered ring of taps at a coarse mip level (the frost), a wider halo that turns bright lights into soft glows, and a milky veil in the `tint` colour that is lit by the scene. Where the glass is clear, the sharp image shows.
- **Water.** The gradient of the fog field marks wipe edges: there the view is bent a few pixels and the rim catches light from the top left. Beads are two layers of hashed cells, each bead kept inside its own cell so a pixel tests one cell per layer. Beads and drips are small lenses that show an inverted, magnified view of the scene with a dark meniscus and a glint.
- **Drips.** Water gathers along the lower edge of each wipe (and under written letters). Each drip waits a moment, then slides with stick-slip motion: it hesitates and lurches, wanders a little sideways, loses volume as it goes and clears a narrow trail that fogs over like any wipe.
- **Writing and demisting.** `write()` renders the text with a round, wide stroke into a mask, which the fog pass sweeps in from left to right. `defog()` clears behind a wavy front that rises from the bottom. A coarse CPU mirror of the fog applies the same wipes, regrowth and sweeps, which is what `cleared` and `ane-fog-reveal` read; nothing is read back from the GPU.
- **The default scene** is painted once with Canvas 2D: building rows with lit windows and falling snow (crisp, so wiping is rewarded), a street glow with light trails, and out-of-focus street lights as bokeh discs.

## Accessibility and performance

- The glass is decorative unless you give it `alt`. Your content stays normal, selectable and accessible DOM on top; the fog is purely visual and nothing depends on wiping it.
- Touch: the element sets `touch-action: pan-y`, so a sideways drag wipes and a vertical swipe still scrolls the page. Set `touch-action: none` on it if you want wipes in every direction (and accept that the page will not scroll from inside it).
- Reduced motion: no drips, and `write()`, `defog()` and `fogUp()` complete at once. Wiping (direct manipulation) and the slow regrowth (a fade, not movement) stay.
- Two small passes per frame plus one full-screen composite. The render scale is capped (DPR ≤ 1.5, about 1.4 MP), starts at half resolution on software renderers and steps down if frames run slow. Once the fog has fully settled the element stops rendering until something changes, and it pauses off screen.
- Without WebGL2, the scene shows blurred behind a tinted veil, without wiping.
