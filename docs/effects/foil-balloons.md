# Foil Balloons (`<ane-foil-balloons>`)

Your number or word as inflated foil balloons on satin ribbons, the kind that spell out a New Year or a birthday. Every glyph is blown up from its outline, with a heat-sealed edge, puckers where the film gathers and a few long folds, and the foil reflects a photo studio that turns with the pointer. The balloons drift, puff up one after another and can be let down to crumpled bags; brush them, poke a dent, or drag one away and let it spring back.

![Foil Balloons preview](../../site/public/media/foil-balloons.gif)

- **Live playground**: https://anticipate218.github.io/ai-native-effects/effects/foil-balloons.html
- **Series**: UI FX
- **Since**: v0.30.0
- [中文文档](../zh-CN/effects/foil-balloons.md)

## When to use it

- New Year, birthday and anniversary heroes: the year, an age or a name in gold.
- Milestones and launches: `★100K★`, `1ST`, `WE'RE OPEN` in holographic or brand colours.
- A countdown's finale: keep the balloons flat (`inflate="0"`) and call `inflate()` at midnight.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/foil-balloons.js"></script>

<ane-foil-balloons text="2027"></ane-foil-balloons>
```

Or via ES module import:

```ts
import 'ai-native-effects/foil-balloons';

const party = document.querySelector('ane-foil-balloons')!;
party.deflate();                                  // flat, one after another
setTimeout(() => party.inflate(), 1500);          // and full again
party.poke(0);                                    // dent the first balloon
party.setAttribute('text', '2028');               // only the changed one puffs up again
party.addEventListener('ane-foil-balloons-change', (e) => console.log(e.detail.state));
```

The element is `display: block`, `--ane-size` wide (100 %) with a 16 / 9 aspect ratio; set `height` in CSS to override it. The background is transparent: put it on your own surface and give `ambient` that colour so the reflections belong to the room.

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `text` | up to 16 characters | `2027` | A–Z (lower case is upper-cased), 0–9, `! ? & + - ♥ ★` are shaped balloons; any other character (CJK, emoji outlines) uses the heaviest system font. <code>&#124;</code> or a newline starts a new line. |
| `color` | `gold` `silver` `rose` `champagne` `sapphire` `ruby` `emerald` `pink` `onyx` `holo`, or CSS colours | `gold` | Foil tint. A comma-separated list cycles per character (`"gold, rose, sapphire"`). |
| `ribbon` | colour, `match`, `none` | `match` | Curling ribbon colour. `none` also gives the balloons more room. |
| `ambient` | colour | `#2b1d45` | The room colour the foil reflects; match your background. |
| `inflate` | `0`–`1` | auto | Flat to full. Without it the balloons puff up the first time they are seen. |
| `intro` | `false` | on | Skip that first puff-up. |
| `float` | `0`–`2` | `1` | Drifting and turning. |
| `crinkle` | `0`–`2` | `1` | Puckers, folds and the facets of an empty balloon. |
| `shadow` | `0`–`1` | `0.3` | Soft drop shadow. |
| `gap` | glyph units | `5` | Space between characters (a glyph is 127 units tall). |
| `interactive` | `false` | on | Ignore the pointer. |
| `label` | text | the text | Accessible name. |
| `seed` | integer | `3` | Tilts, drift phases and creases. |
| `size` | CSS length | `100%` | Width (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Time scale. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

## JavaScript API & events

- `inflate()`, `deflate()`, `toggle()` puff up or let the air out, one balloon after another (the same as setting `inflate`).
- `poke(index?, u?, v?, strength?)` dents balloon `index` (random by default) at texture point `(u, v)` and knocks it away.
- `state` (`inflated` · `deflated` · `inflating` · `deflating`), `inflation` (mean air, 0–1), `webgl`, `frames`.
- `balloons`: each balloon's `char`, centre `x`, `y` and `width`, `height` in element CSS px, for overlays such as a label pinned to a digit.
- `ane-foil-balloons-change`: `detail: { state }` when all balloons finish inflating or deflating.
- `ane-foil-balloons-poke`: `detail: { index, char }`.

## How it works

- **Letters.** A small single-line alphabet drawn with a fat round brush (heart and star are filled shapes), so balloons look the same on every platform.
- **Inflation.** Each glyph's coverage goes through an exact distance transform (Felzenszwalb & Huttenlocher) to leave a flat, sealed flange. Inside it, `∇²u = −2` is solved coarse to fine and the height is `√u`, so a straight stroke comes out exactly round; big shapes like the heart are softly capped. Puckers run inwards from the seam, a few long folds cross the body, and the empty state is made of Worley crease plates. The slopes are precomputed into float textures.
- **Foil.** The shader turns the slopes with the balloon (roll, yaw, pitch), reflects the view off them into a procedural studio (softboxes, a bright ceiling, the room colour on the floor) with the foil tint as Fresnel reflectance, widens the softbox edges where the reflection turns fast (so the crimped seal does not sparkle) and tone maps. A blurred copy of each shape casts the shadow.
- **Motion.** Drifting is periodic over 10 s. Brushes, drags and pokes act on lightly damped springs that stiffen as air leaves, and neighbours push each other apart. The element’s box is a wall: a dragged or bouncing balloon stops at its edge instead of being cut off. Each ribbon is a follow-the-leader Verlet chain that keeps its length exactly (with the velocity correction of Müller et al., 2012) and a memory of its curl.

## Accessibility

- The balloons are an image named after the text (or `label`); the canvas itself is hidden from assistive technology. Dragging and poking are decorative extras, never the only way to reach anything.
- Reduced motion: the balloons are full at once, do not drift, ignore brushing and dragging, and `inflate()` / `deflate()` switch instantly. With nothing changing, nothing is redrawn.

## Performance

- One WebGL2 canvas, one textured quad per balloon: about 0.1–0.25 ms of main-thread time per frame (measured on the playground, GPU and software rendering).
- Balloon surfaces are built in JavaScript once per glyph (a few tens of milliseconds each at hero size) and cached, so changing colours or seeds is cheap and resizing reuses them.
- Resolution is capped at 1.5× device pixels, starts lower on software renderers and drops if frames run slow. The loop pauses off-screen and stops redrawing once nothing moves (`float="0"` or all balloons flat).
- Without WebGL2 the balloons are painted flat in 2D with a foil-like gradient.

## Credits

Inspired by the gold mylar number balloons of New Year and birthday parties and by the "chrome / balloon type" look in current design galleries. Original implementation; see [CREDITS](../CREDITS.md).
