# String Lights (`<ane-string-lights>`)

Festoon lights strung across the top of a night hero. The bulbs hang from a real rope simulation and swing on a breeze; strings at different depths are seen through a lens, so the far ones melt into bokeh and `focus` racks between them like a camera. Brush the strings with the pointer, pull one down and let go, or tap a bulb to pluck it (a loose bulb flickers). Flip the power and the current runs along each string while every filament warms up from a dull red; switch off and they cool the other way. Your own content sits on top.

![String Lights preview](../../site/public/media/string-lights.gif)

- **Live playground**: https://anticipate218.github.io/ai-native-effects/effects/string-lights.html
- **Series**: UI FX
- **Since**: v0.29.0
- [中文文档](../zh-CN/effects/string-lights.md)

## When to use it

- Night and holiday heroes: a winter market, a rooftop bar, an outdoor cinema, a wedding or a garden party. The lights are the mood; the headline sits underneath.
- Seasonal landing pages and countdowns. A `curtain` of fairy lights makes a quiet full-page backdrop.
- A light switch that means something: tie `power` to a "lights on" toggle, an opening-hours state or the moment a countdown ends.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/string-lights.js"></script>

<ane-string-lights style="min-height: 560px">
  <h1>Meet me under the lights.</h1>
  <a href="/visit">Plan your evening</a>
</ane-string-lights>
```

Or via ES module import:

```ts
import 'ai-native-effects/string-lights';

const lights = document.querySelector('ane-string-lights')!;
lights.switchOff();                          // filaments cool through red
setTimeout(() => lights.switchOn(), 1200);   // the current runs along each string
lights.setAttribute('focus', '1');           // rack focus to the far strings
lights.pluck(320, 90, 1.5);                  // flick the string nearest to (320, 90)
lights.addEventListener('ane-string-lights-change', (e) => console.log(e.detail.power));
```

The element is `display: block`, `width: 100%` and at least `--ane-size` (360 px) tall. Its default background is a dark night gradient; set `background` on the element to use your own (the lights are drawn on a transparent canvas). Content inside is laid out on top and keeps its own links and buttons: presses that start on a link, button or form field never grab a string.

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `layout` | `canopy` · `curtain` | `canopy` | Strings swagged across the top band (the nearest deep, the ones behind crossing it or hanging high), or a curtain of strands hanging from the top edge, shorter in the middle so a headline stays clear. |
| `bulb` | `globe` · `edison` · `fairy` | `globe` (canopy), `fairy` (curtain) | Clear G40 globes with a coiled filament, amber Edison teardrops with a squirrel-cage filament, or micro LEDs on copper wire. |
| `color` | colour, or a comma-separated list | `#ffb35c` | Light colour. Several colours alternate along each string (`"#ff5a5f, #ffc93c, #3ddc84, #4cc9f0"`). |
| `wire` | colour | black (copper for fairy lights) | Wire colour. |
| `strings` | `1`–`8` (canopy), `1`–`48` (curtain) | `4`, or one strand per ~44 px | Number of strings, nearest first; the others hang farther away. |
| `bulb-size`, `spacing` | CSS px | from the width | Diameter and spacing of the nearest bulbs. Farther strings scale with their distance. |
| `sag` | `0`–`2` | `1` | How deep the strings hang (curtain: how long the strands are). |
| `focus` | `0`–`1` | `0` | Depth in focus: `0` the nearest string, `1` the farthest. Changes rack smoothly (critically damped, about a second). |
| `blur` | `0`–`2` | `1` | Aperture: how far out-of-focus lights spread into bokeh discs. `0` keeps everything sharp. |
| `glow` | `0`–`2` | `1` | Halo around each bulb and the warm haze in the air. |
| `sway` | `0`–`2` | `1` | Ambient breeze. `0` holds the strings still (they still answer the pointer). |
| `pattern` | `steady` · `twinkle` · `chase` · `wave` | `steady` | A steady glow with a faint shimmer, a random twinkle, a theatre chase (every third bulb), or a swell of light rolling along the strings. |
| `power` | `on` · `off` | `on` | Switching on runs the current along each string (a few cold bulbs stutter) and warms every filament up from red; off lets them cool. LEDs switch almost at once. |
| `interactive` | `false` | on | Ignore the pointer. |
| `label` | text | none | Describes the lights to assistive technology (`role="img"`). Without it the canvas is decorative. |
| `seed` | integer | `7` | Layout seed. |
| `size` | CSS length | `360px` | Minimum height (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Time scale of the breeze and the patterns. Your touches, the power switch and focus pulls run in real time. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

## JavaScript API & events

- `switchOn()`, `switchOff()`, `toggle()` flip the power (the same as setting `power`).
- `pluck(x?, y?, strength?)` flicks the string nearest to `(x, y)` (element CSS px; default the middle of the nearest string), `strength` 0–3. Returns `false` when nothing can move (reduced motion, no size yet).
- `power` (`on` · `off`), `lit` (mean light output of all bulbs, 0–1, while they warm up or cool down), `swinging` (a touched string is still moving), `focusDepth` (the depth in focus right now), `bulbCount`, `stringCount`, `frames`.
- `bulbs`: where every bulb is drawn (`x`, `y`, the centre of the glass in element CSS px), its string's depth `z` and its `light`; handy to pin a label to a bulb.
- `ane-string-lights-change`: `detail: { power }` whenever the power is switched.

## How it works

- **Ropes.** Every string is a Verlet rope: wire particles joined by distance constraints, both ends fixed (a curtain strand only at the top). Each globe hangs from the wire as a pendulum particle that also pulls the wire down a little, so bulbs swing with follow-through. Long chains stretch under their own weight with a few iterations, so every particle is also tethered to the fixed ends (long-range attachments, after Kim, Chentanez & Müller-Fischer, 2012). Each rope is settled once into its exact rest pose; after a touch it swings, calms down and snaps back to that pose, and the simulation stops.
- **Breeze.** The ambient sway is not simulated: standing-wave modes on each swag (a swing that grows downwards on a strand) and a gust of bulb swings running along the string are added on top of the rope. Every ambient motion and light pattern repeats exactly every 12 s, so recordings loop seamlessly.
- **Touch.** A moving mouse brushes the strings: particles near its path pick up a share of its motion. A press grabs the wire point or the bulb under it; the pull is limited to what the wire's length allows, so a taut string resists instead of stretching, and letting go swings it back. A tap is a pluck: the wire bounces and the nearest bulbs flicker like a loose contact. Touch keeps vertical scrolling (`touch-action: pan-y`).
- **Lens.** Strings sit at depths 1–3; on screen they scale by 1/distance, and each light's blur disc follows a thin lens, `|1/d − 1/d_focus|`. Sharp bulbs are drawn as sprites (socket, clear glass with reflections, the glowing glass and a white-hot filament); out of focus they become flat discs with a slightly brighter rim, dimmer as they grow (the same light spread out) and warmer when dim. A low-resolution layer of soft glare adds the haze in the air.
- **Filaments.** Light output follows heat (`heat^2.2`), heat follows the current exponentially (85 ms up, 110 ms down), and while a filament is cool its glow shifts to a red ember layer. Switching on reaches each bulb in turn along its string.
- **Canvas 2D.** Everything is painted from sprites made once per size and colour, with additive blending for light. The canvas is capped at 1.5× device pixels and lowers its resolution if frames run slow.

## Accessibility

- The canvas is decorative (`aria-hidden`) unless `label` is set, in which case it is an image with that name. Your content inside stays fully accessible, and presses on links, buttons and form fields belong to them.
- Reduced motion: no breeze and no patterns (a steady glow), the power and focus switch at once, and the pointer moves nothing. With nothing changing, nothing is redrawn.

## Performance

- About 0.2–0.8 ms of main-thread time per frame for 60–200 bulbs (measured on the playground, including software rendering), one canvas, no WebGL needed. Ropes are only simulated while they move.
- The loop pauses off-screen; a power or focus change made while off-screen finishes at once.

## Credits

Inspired by the "hung with light" festoon-light hero direction in the public motionsites.ai gallery, and by night photographs of festoon strings with a shallow depth of field. Original implementation; see [CREDITS](../CREDITS.md).
