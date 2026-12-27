# Snow Globe (`<ane-snow-globe>`)

A glass snow globe on a turned wooden base, the kind with a tiny winter inside. Pick it up and shake it: snow lifts off the roofs and the ground, fills the water, swirls, and drifts back down over a few seconds, gathering on the cabin, the trees, a set of gold numbers or your own picture.

![Snow Globe preview](../../site/public/media/snow-globe.gif)

- **Live playground**: https://anticipate218.github.io/ai-native-effects/effects/snow-globe.html
- **Series**: UI FX
- **Since**: v0.31.0
- [中文文档](../zh-CN/effects/snow-globe.md)

## When to use it

- Holiday and winter heroes, gift shops, "order by Friday" pages: a keepsake people want to touch.
- Year-in-review and anniversary cards: put the year in gold (`figure="2027"`) or your product shot (`src`) inside.
- Empty states, 404 pages and seasonal easter eggs that reward a click.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/snow-globe.js"></script>

<ane-snow-globe plate="Winter 2026"></ane-snow-globe>
```

Or via ES module import:

```ts
import 'ai-native-effects/snow-globe';

const globe = document.querySelector('ane-snow-globe')!;
globe.shake();                          // or globe.shake(0.4) for a nudge
globe.addEventListener('ane-snow-globe-settle', () => console.log('all snow at rest'));
globe.setAttribute('figure', '2027');   // gold numbers inside
globe.calm();                           // put the snow back at once
```

The element is `display: block`, `--ane-size` wide (360px) with a 5 / 6 aspect ratio; the space above the globe is where it can be lifted. The background is transparent: stand it on your own table.

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `scene` | `cabin` `tree` `pines` `none` | `cabin` | A lit log cabin with a snowman and a lamp, a decorated tree with presents, a pine forest, or just the far trees. |
| `figure` | up to 8 characters | – | Big golden characters instead of the centrepiece. |
| `src` | image URL | – | Your own picture inside, on a bank of snow. Same origin or CORS-enabled, or the scene stays. A transparent PNG or SVG works best. |
| `plate` | text | `Let it snow` | Engraved on the brass plate; an empty string removes the plate. |
| `base` | `walnut` `oak` `ivory` `onyx` | `walnut` | Turned wood or lacquer. |
| `flakes` | `0`–`3000` | `900` | Number of flakes. |
| `glitter` | `0`–`1` | `0.07` | Share of gold glitter that flashes as it turns. |
| `ambient` | `0`–`1` | `0.6` | Snow that keeps drifting once everything has settled; `0` lets the globe go completely still. |
| `settle` | `2`–`30` seconds | `7` | How long a good shake takes to settle. |
| `snow` | colour | `#ffffff` | Flakes (also `--ane-snow`). |
| `sky` | colour | `#23447a` | The evening inside (also `--ane-sky`). |
| `glow` | colour | `#ffb252` | Windows and lamps (also `--ane-glow`). |
| `intro` | `false` | on | Skip the little swirl the first time it is seen. |
| `interactive` | `false` | on | No dragging, clicking or button role. |
| `label` | text | from the contents | Accessible name. |
| `seed` | integer | `5` | Where flakes and lumps of snow fall. |
| `size` | CSS length | `360px` | Width (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Time scale. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

## JavaScript API & events

- `shake(strength = 1)` shakes the globe where it stands (`0`–`1.5`); `calm()` puts all the snow back at once.
- `energy` (turbulence left), `airborne` (resting flakes still in the water), `settled`, `flakeCount`, `webgl`, `frames`.
- `globe`: centre `x`, `y` and `radius` of the glass in element CSS px, for overlays; `offset`: how far it has been moved.
- `ane-snow-globe-shake`: `detail: { strength }`, once per shake. `shake()`, a click or a key fire it at once; by hand it fires on a hard jolt, or once a gentler shake has sent about an eighth of the resting snow up. The same gesture counts the same at any frame rate.
- `ane-snow-globe-settle`: when the last flake is back at rest.

## How it works

- **Diorama.** The sky, mountains, ground, trees and centrepiece are painted once with Canvas 2D into layers at different depths. The top outline of each object layer is read back, so snow can land on roofs, branches, numbers or any picture; numbers and pictures also get a rim of snow along their upper edges.
- **Snow.** Each flake has a rest spot on the mound or along an outline. A shake detaches it and flings it towards its own random spot in the water; a turning body of water (applied as a true rotation, so flakes do not pile up against the glass), a few eddies, churn and gravity move it. As the water calms it drifts home, so the globe returns exactly to how it looked, which also makes recordings loop.
- **Hand.** Dragging is a stiff spring to the pointer, and the globe's acceleration is passed to the snow, so gentle moves barely stir it and quick strokes raise a blizzard. Let go and it drops back to the table with a small hop.
- **Glass.** WebGL2 composites the layers and the flakes (as point sprites, back to front) into an image, then draws it through a sphere: magnified in the middle, squeezed and cooler at the edge with a little colour fringing, with Fresnel reflections of the room, a framed window, a warm second light and the light the water gathers along the bottom.

## Accessibility

- The globe is a button named after its contents (or `label`), with a focus ring; Enter or Space shakes it and the arrow keys give it a shove. With `interactive="false"` it is an image.
- Reduced motion: no intro, no drifting and no dragging; shaking swaps to a still picture with snow in the air. Nothing is redrawn while nothing changes.
- Touch: dragging on the globe moves it; the rest of the page still scrolls.

## Performance

- Measured with Edge on a desktop: about 0.2 ms of main-thread time per frame with 900 flakes mid-shake (simulation and draw calls), about 0.7 ms with the CPU throttled 4×; 2000 flakes take about 0.3 ms and 1.2 ms. Repainting the scene takes 4–10 ms (about 30 ms throttled).
- The diorama is painted once per size or content change. Resolution is capped at 1.5× device pixels, starts lower on software renderers and drops if frames run slow. The loop pauses off-screen.
- Without WebGL2 the same layers and flakes are drawn flat in 2D with painted highlights.

## Credits

Inspired by the glass snow globes of winter gift shops. Original implementation; see [CREDITS](../CREDITS.md).
