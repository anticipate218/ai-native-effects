# Caustics · `<ane-caustics>`

<img src="../../site/public/media/caustics.gif" width="640" alt="Caustics: a summer landing page for an open-air pool; in a rounded panel, sunlight focused by the moving water draws a bright web of caustics across white mosaic tiles and two dark lane lines that wobble under the surface; the cursor glides across the pool leaving a wake, clicks to splash a ring that spreads and bounces off the walls, then moves on to the Book a swim button">

**Sunlit water, seen from above.** The moving surface **focuses the light** into the bright, shifting web of **caustics** you see on the floor of a pool. The mosaic tiles **wobble** under the swell, the walls cast a narrow shadow and the steepest ripples **glitter**. The pointer leaves a **wake**, and a click or tap **splashes** rings that spread and **bounce off the walls**, with their own caustic rings on the floor. Lane lines and lettering can be laid into the tiles, or you can put any image under the water. Your content stays on top.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/caustics.html)** · [中文文档](../zh-CN/effects/caustics.md)

## Install

```html
<!-- CDN, no build step -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/caustics.js"></script>
```

```bash
npm install github:anticipate218/ai-native-effects
```

```ts
import 'ai-native-effects/caustics';
```

## Usage

```html
<!-- A hero: the water is the background, your content sits on top -->
<ane-caustics lanes="2" style="min-height: 560px">
  <h1>Dive in.</h1>
  <a href="/book">Book a swim</a>
</ane-caustics>

<!-- A card-sized pool with lettering in the mosaic, rounded like a photo -->
<ane-caustics mark="LIDO" tile="18" style="height: 360px; border-radius: 24px"></ane-caustics>

<!-- Open water over an image (served with CORS), bluer water, a light shower -->
<ane-caustics src="/img/summer-collection.jpg" alt="The summer collection, laid out under water"
  edges="open" color="#3fb5e8" rain="4"></ane-caustics>

<!-- Calm and slow: still water that only moves when you touch it -->
<ane-caustics waves="0" ripple="1.4"></ane-caustics>
```

```ts
const pool = document.querySelector('ane-caustics')!;
pool.drop(240, 160, 1.5);              // splash at (x, y) in the element's CSS px
pool.setAttribute('rain', '8');        // a passing shower
console.log(pool.rippling);            // true while the rings spread
```

The element is a block that fills its width; give it a height (`min-height`, `size` or your layout). Give it a `border-radius` to round the pool: the water is clipped to it. Content you put inside sits on top of the water, and pointer moves over it still stir the water.

## API

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `color` | colour | `#4cc6d3` | The water. Flat water over a white floor shows exactly this colour; caustics are brighter, the troughs between them darker. |
| `floor` | colour | `#eef5f3` | Tile colour (grout is a shade darker; each tile varies slightly). |
| `accent` | colour | `#173f63` | Lane lines and lettering. |
| `tile` | `0` or `6`–`96` (CSS px) | `26` | Mosaic tile size; `0` for a plain floor. |
| `lanes` | `0`–`8` | `0` | Lane lines along the floor, each ending in a T short of the walls. |
| `mark` | text | none | Text laid into the floor in accent tiles (up to 24 characters; short words read best). |
| `depth` | `40`–`1200` (CSS px) | `640` | Water depth. Deeper water focuses the light into sharper, brighter lines; shallow water gives soft, dappled light. |
| `light` | `0`–`3` | `1` | Caustics strength (`0`: even light). |
| `waves` | `0`–`2` | `1` | Ambient swell (`0`: still water that only moves when disturbed). |
| `scale` | `0.4`–`3` | `1` | Size of the waves and the caustic cells (scales the depth with them, so the look stays the same, just bigger). |
| `ripple` | `0`–`2` | `1` | Strength of pointer wakes and splashes (`0`: the pointer leaves the water alone). |
| `rain` | `0`–`30` | `0` | Rain drops per second. |
| `glints` | `0`–`2` | `1` | Sun glitter on steep ripples and wave crests. |
| `edges` | `walls` `open` | `walls` | Walls shade the edges, cast a narrow shadow on the sunny side and reflect ripples. Open water is lit right to the edge (light comes in from outside) and lets ripples run out. |
| `src`, `alt` | URL, text | tiles | An image on the floor instead of tiles, cover-fitted. Images from another origin need CORS. With `alt` the canvas is announced as an image; without it the water is decorative. |
| `quality` | `0.3`–`1` | `1` | Render scale (also lowered automatically on slow devices). |
| `speed` | `0`–`5` | `1` | Time scale of the swell and the rain. Ripples you make always run in real time, so `speed="0"` gives still water that still reacts. |
| `seed`, `motion`, `size` | | `3`, `auto`, `320px` | Wave seed, reduced motion, minimum height. |

| Member | Description |
| --- | --- |
| `drop(x, y, strength = 1)` | Splashes a drop at `(x, y)` in the element's CSS px. `strength` 0–3 (scaled by `ripple`). |
| `rippling` | `true` while ripples from the pointer, `drop()` or rain are still spreading. |
| `webgl` | Whether WebGL2 is running. |
| `::part(content)` | The layer that holds your content. |

## How it works

- **The surface** is the sum of two things. The **swell** is seven wave trains crossing at golden-angle steps around a random wind heading, so they focus light into a web of cells rather than stripes; each makes a whole number of cycles every 10 s, so the water loops seamlessly. **Ripples** live in a height field on a coarse grid (one cell per 4 CSS px) stepped at 60 Hz with a damped wave equation; its edges reflect waves like pool walls (with `edges="open"` a sponge layer absorbs them instead). Wakes press capsule-shaped dimples along the pointer's path, splashes and rain drops press round ones.
- **Caustics** come from a dense triangle mesh laid over the surface. Each vertex refracts the sunlight through the local surface normal (Snell's law) down to the floor; each triangle then adds *the area its light covered on flat water ÷ the area it covers now* to a light texture, with additive blending. Where the surface bunches light together, the triangles shrink and get brighter, and where they fold over, their light adds up. Those are the bright lines. The ratio comes from screen-space derivatives of the triangle's flat-water position, so it is exact per triangle. With walls, light only enters inside them, which gives the narrow wall shadow with a soft penumbra.
- **The picture**: every pixel refracts the view ray through the surface to the floor point it sees (that is the wobble), samples the painted floor and the caustics there (through a small tent filter that hides the mesh facets), and multiplies by the water colour. The lighting is normalised so flat water shows `color` exactly. A faint sky sheen follows the slopes, glitter flashes where tiny facets tilt to a low sun, and bright light spills into all channels and rolls off towards white instead of clipping.
- **The floor** is painted once per size with Canvas 2D: grout, then each tile with a slight tone of its own and a soft sheen, then lanes and lettering in accent tiles (text is drawn at four times the tile resolution, and a tile turns accent when the letters cover more than half of it).
- **Settling**: a conservative estimate of the tallest ripple decays with the same damping as the simulation. Below a small threshold the last traces are faded out with stronger damping over about a quarter of a second (caustics magnify even tiny ripples, so they are not cut off), then the grid is flattened exactly.

## Accessibility and performance

- The water is decorative unless you give it `alt`. Your content stays normal, selectable and accessible DOM on top; nothing depends on touching the water.
- Touch: the element sets `touch-action: pan-y`, so a sideways drag makes a wake, a tap splashes and a vertical swipe still scrolls the page.
- Reduced motion: still water. No swell, no rain and no ripples from the pointer or `drop()`; the still frame is drawn once, and again only when an attribute or the size changes.
- Three passes per frame: the ripple grid (only while there are ripples), the light mesh (at most ~260 k vertices into at most ~0.9 M texels, one texel per CSS px for card-sized pools) and one composite. The render scale is capped (DPR ≤ 1.5, about 1.4 MP), starts at half resolution on software renderers and steps down if frames run slow. With a still swell (`waves="0"`, `speed="0"` or reduced motion) the element stops drawing once the ripples have settled, and it pauses off screen.
- Ripples need float render targets (`EXT_color_buffer_float`, available almost everywhere WebGL2 is). Without them the swell and caustics still run, from an 8-bit light texture. Without WebGL2 the painted floor shows, tinted with the water colour.
