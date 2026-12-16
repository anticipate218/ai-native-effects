# Exploded Stack · `<ane-exploded-stack>`

<img src="../../site/public/media/exploded-stack.gif" width="640" alt="Exploded Stack: a SaaS landing page whose analytics dashboard comes apart on hover; the app shell, chart, metric tiles and an overlay with a toast lift apart in an axonometric view with glass sheets and leader-line callouts, the chart and the overlay are inspected from their callouts, and the dashboard locks back together, pixel for pixel">

**An interface that comes apart into its layers.** Each child element is one layer of a real, interactive UI: an app shell, a chart, metric tiles, an overlay. Together they look like one flat interface. On **hover**, **scroll** or command the stack turns to an **axonometric view** and the layers **lift apart** along their normal, peeling from the top, each on a faint **glass sheet** with a **light sweep** across it, above a dotted floor. **Leader-line callouts** name every layer. Hover or focus a callout to **inspect** its layer (it rises, glows and the rest dim), move the pointer to **look around** the stack, and when you leave it **locks back together**, landing bottom-up, pixel for pixel.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/exploded-stack.html)** · [中文文档](../zh-CN/effects/exploded-stack.md)

## When to use it

- A "how it's built" or "anatomy" section on a product landing page: show that the dashboard is made of components.
- Design-system and component docs: take a card, a modal or a navigation bar apart into its surfaces.
- Case studies and portfolios: present a layered composition (background, artwork, type, UI chrome) and its parts.

## Install

```html
<!-- CDN, no build step -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/exploded-stack.js"></script>
```

```bash
npm install github:anticipate218/ai-native-effects
```

```ts
import 'ai-native-effects/exploded-stack';
```

## Usage

```html
<!-- One child per layer, bottom first. Each child fills the layer box; position its content inside. -->
<ane-exploded-stack layer-width="420" layer-height="272" style="height: 460px" label="Our dashboard, layer by layer">
  <div class="shell" data-label="App shell" data-note="Frame · sidebar · grid">…</div>
  <div data-label="Data" data-note="Live area chart" data-anchor="0.97 0.93"><div class="chart">…</div></div>
  <div data-label="Metrics" data-note="Counters · deltas" data-anchor="0.97 0.24"><div class="tiles">…</div></div>
  <div data-label="Overlay" data-note="Toasts · presence"><div class="toast">…</div></div>
</ane-exploded-stack>

<!-- Explode as the section scrolls to the middle of the viewport, callouts on the left, no floor -->
<ane-exploded-stack trigger="scroll" callouts="left" floor="none">…</ane-exploded-stack>
```

```ts
const stack = document.querySelector('ane-exploded-stack')!;
await stack.explode();          // also collapse(), toggle(); or stack.progress = 0.5 to scrub it yourself
stack.inspect(1);               // lift and outline layer 2, dim the rest; inspect() clears
stack.addEventListener('ane-stack-change', (e) => console.log(e.detail.exploded ? 'apart' : 'together'));
stack.addEventListener('ane-stack-inspect', (e) => console.log('inspecting layer', e.detail.index));
```

The element is a block that fills its width; give it a height (`size`, CSS or your layout). Without `layer-width` / `layer-height` the layers are the size of the element; bigger layers are scaled down to fit. Upper layers are usually transparent apart from their own pieces: give empty layer areas `pointer-events: none` (and their content `pointer-events: auto`) if lower layers have to stay clickable while flat.

## API

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `hover` `scroll` `manual` | `hover` | `hover`: explode while a mouse is over the stack or focus is inside it, and on a tap (touch and pen). `scroll`: explode as the stack's centre moves from 92% to 50% of the viewport height, scrubbed with the scroll. `manual`: only `exploded`, `progress` and the methods. |
| `exploded` | boolean | | Explode, with any trigger. |
| `progress` | `0`–`1` | | Drive the stack yourself (overrides the trigger), e.g. from your own scroll timeline. |
| `gap` | `0`–`400` (px) | `80` | Distance between layers when apart. |
| `tilt`, `twist` | `0`–`80`, `-90`–`90` (degrees) | `52`, `-30` | Camera of the exploded view: tilted back, and turned in the layer plane. |
| `perspective` | `300`–`8000` (px) | `1800` | Perspective distance (vanishing point at the centre). |
| `parallax` | `0`–`20` (degrees) | `6` | How far the pointer turns the exploded view. |
| `stagger` | `0`–`0.2` | `0.1` | Delay between layers, as a share of the transition. |
| `layer-width`, `layer-height` | px | element size | Size of the layers. |
| `callouts` | `right` `left` `none` | `right` | Leader-line labels from each layer's `data-label` and `data-note`; compact (titles only) below 480 px. |
| `sheets` | `0`–`1` | `1` | Opacity of the glass sheet behind each layer while apart. |
| `floor` | `grid` `shadow` `none` | `grid` | The floor under the stack. |
| `accent` | colour | `#8b7bff` | Callout numbers, anchors and the inspected layer's outline. |
| `label` | text | `Exploded view` | Accessible name of the group. |
| `size`, `speed`, `motion` | CSS length, `0`–`5`, `auto` `reduce` `full` | `440px`, `1`, `auto` | Height; time scale (`0` switches instantly); reduced motion. |

| Layer attribute | Description |
| --- | --- |
| `data-label`, `data-note` | Callout title and second line (default: "Layer n"). |
| `data-anchor` | `"x y"` as fractions of the layer box: where the leader line starts. Default: the layer corner nearest the callouts. Point it at the piece the layer adds (on the callout side). |

| Member | Description |
| --- | --- |
| `explode()`, `collapse()`, `toggle()` | Set or clear `exploded` (collapse also releases a tap). The promise resolves when the stack has settled. |
| `inspect(index?)`, `inspected` | Lift and outline one layer and dim the others; `-1` or no argument clears. Hovering or focusing a callout inspects too; clicking it pins the inspection. |
| `progress`, `exploded`, `moving`, `layers` | Animated progress (0–1), target state, whether it is still moving, the layer elements. |
| `ane-stack-change` | Event when the stack starts to explode or collapse; `detail.exploded`. |
| `ane-stack-inspect` | Event when the inspected layer changes; `detail.index` (`-1` = none). |
| `::part(stage)`, `::part(sheet)`, `::part(floor)`, `::part(callouts)`, `::part(callout)` | Styling hooks. CSS custom properties: `--ane-stack-accent`, `--ane-stack-ink`, `--ane-stack-muted`, `--ane-stack-line`, `--ane-stack-sheet`, `--ane-stack-radius`. |

## How it works

- **One matrix per layer.** The component computes every layer's `matrix3d()` itself: perspective about the centre, then position, scale, tilt and twist of the camera, then the layer's lift along its normal. Layers are parallel planes painted in DOM order, so no `preserve-3d` depth sorting is involved. The same matrices project each layer's anchor to the screen, so the leader lines stay pinned to the layers while they move.
- **Fit.** The exploded pose is scaled and centred so the projected corners of the whole stack, across the full pointer-parallax range and the inspection lift, fit the element next to the callout column. Flat, the layers get a plain 2D transform (pixel-exact, crisp text).
- **Motion.** One spring drives the transition with a little overshoot. The camera turns during the first 72% of it; the layers ease in one after another from the top and all arrive together, so they peel apart from the top and land bottom-up. A sweep of light crosses each sheet as it arrives, and the top layer as the stack locks shut. While apart, the layers float a few pixels and the pointer turns the view.
- **Callouts.** Labels are DOM buttons in the shadow root that move with `transform` only; the leader lines and anchor rings are drawn on one canvas. Labels are placed from the pose without look-around, float or lift, so a label never slides out from under the pointer that is hovering it.

## Accessibility and performance

- The stack is a `role="group"` with `aria-roledescription="exploded view"` and an accessible name (`label`). Your layers stay ordinary DOM: text is selectable, links and buttons work and are announced as usual.
- With `trigger="hover"` the element is focusable: keyboard focus explodes it, Tab then reaches the callout buttons (focus inspects a layer, Enter pins it, Escape clears), and Enter / Space on the stack pins it open. A polite live region announces "Exploded view, n layers" and "Collapsed".
- Reduced motion: explode, collapse and inspect switch at once; no spring, stagger, sweeps, float or parallax; `trigger="scroll"` switches at the halfway point instead of scrubbing.
- Per frame, only `transform` and `opacity` change, plus one small canvas for the leader lines. Once flat and settled, the element stops drawing; it pauses off screen, and state changes made off screen apply at once.
