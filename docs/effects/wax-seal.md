# Wax Seal (`<ane-wax-seal>`)

A 3D poured sealing-wax emblem rendered in WebGL2 with an embossed brass-die relief, subsurface scattering, metallic gold rubbing, interactive studio lighting, and a 3-way brittle fracture.

![Wax Seal preview](../../site/public/media/wax-seal.gif)

- **Live playground**: https://anticipate218.github.io/ai-native-effects/effects/wax-seal.html
- **Series**: UI FX
- **Since**: v0.27.0

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/wax-seal.js"></script>

<ane-wax-seal monogram="V" motif="wreath" color="#8f1d24" accent="#e4b96b"></ane-wax-seal>
```

Or via ES module import:

```ts
import 'ai-native-effects/wax-seal';
```

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `monogram` | 1–3 characters | `A` | Centre monogram embossed into the wax. |
| `motif` | `wreath` · `ring` · `star` · `none` | `wreath` | Brass-die border ornament around the monogram. |
| `state` | `molten` · `stamped` · `broken` | `stamped` | Seal lifecycle state. |
| `color` | any CSS color | `#8f1d24` | Wax body color. |
| `accent` | any CSS color | `#e4b96b` | Metallic rubbing color on raised relief peaks. |
| `gold` | `0`–`1` | `0.45` | Amount of metallic rubbing on raised relief. |
| `gloss` | `0`–`1` | `0.68` | Surface glossiness. |
| `duration` | `100`–`4000` ms | `650` | Duration of stamp and fracture transitions. |
| `interactive` | `true` · `false` | `true` | Enables pointer light tracking, press feedback, and click-to-toggle state. |
| `seed` | `0`–`9999` | `1` | Deterministic seed for organic puddle lobes and fracture angles. |
| `quality` | `0.3`–`1.5` | auto | Render resolution multiplier (auto-adapts on slow frames). |
| `label` | string | auto | Accessible `aria-label` on the canvas. |
| `size` | CSS length | `220px` | Width and height (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Animation time scale. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

## JavaScript API & Events

- `el.stamp()` — transitions to `state="stamped"`.
- `el.break()` — fractures the seal into three shards (`state="broken"`).
- `el.reset()` — resets to a molten wax dome (`state="molten"`).
- `el.state`, `el.stamped`, `el.cracked`, `el.webgl`, `el.frames` — live state getters.
- `ane-wax-seal-change` — dispatched when a click toggles the seal state (`detail: { state }`).

## Accessibility & Reduced Motion

- The canvas exposes `role="img"` with an automatic `aria-label` describing the monogram and state (overridable via `label`).
- Under `prefers-reduced-motion: reduce` (or `motion="reduce"`), state changes snap immediately and pointer movement does not redraw the seal.
- When WebGL2 is unavailable, a static Canvas 2D seal is drawn as a fallback.
