# Beam Border · `<ane-beam-border>`

<img src="../../site/public/media/beam-border.gif" width="480" alt="Beam Border preview">

A comet-tailed beam that circles the rounded border of any card or button. It moves along an arc-length parameterised outline, so it keeps the same on-screen speed through the corners. Bring the pointer (or keyboard focus) close and the beam springs to the nearest point on the border and follows it; click and it splits in two, races round both sides and flashes where the halves meet. It marks the one element on screen that is live, busy or worth acting on, without adding a spinner or changing the layout.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/beam-border.html)** · [中文文档](../zh-CN/effects/beam-border.md)

## When to use it

- A card that is "thinking": an agent step, a running tool call, a response still streaming.
- The primary call to action in a pricing table or empty state, where pointer attraction rewards a hover.
- Confirming a click on a card with the split-and-flash burst (listen for `ane-beam-burst`).
- Not for dense lists or tables: several beams moving at once compete for attention. Use one per view.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/beam-border.js"></script>
<ane-beam-border radius="12">
  <button class="cta">Get started</button>
</ane-beam-border>
```

```ts
import 'ai-native-effects/beam-border';
```

The element is `inline-block` and sizes to its content. Give the slotted content `border-radius: inherit` so it matches the beam's corners.

```ts
const el = document.querySelector('ane-beam-border')!;
el.burst(0.25);                        // split from a quarter of the way round
el.addEventListener('ane-beam-burst', (e) => console.log(e.detail.at));
```

## API

### Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `color` | any CSS color | `--ane-primary`, else `#7c5cff` | Beam head colour. |
| `accent` | any CSS color | `--ane-accent`, else `#5ef2ff` | Beam tail colour; the tail fades from `color` to `accent`. |
| `track` | CSS color or `none` | `rgba(255,255,255,0.08)` | Static border drawn under the beam. `none` hides it. |
| `radius` | `0`–`999` (CSS px) | the host's `border-radius`, else `16` | Corner radius. Clamped to half the shorter side. |
| `thickness` | `0.5`–`8` (CSS px) | `2` | Line width. The glow around the head is up to 4.5× this wide. |
| `length` | `0.05`–`0.9` | `0.28` | Tail length as a fraction of the perimeter. |
| `beams` | `1`–`4` | `1` | Cruising beams, spaced evenly round the border. A burst always uses two. |
| `attract` | `0`–`2000` (CSS px) | `120` | Pointer attraction radius, measured from the border. Inside the element always attracts. `0` disables following (pointer and focus). |
| `burst` | `on` `off` | `on` | Split the beam on click. |
| `speed` | number | `1` | Time scale. At `1` a beam laps the border every 4 s. |
| `motion` | `auto` `reduce` `full` | `auto` | `auto` follows `prefers-reduced-motion`. |

### Properties and methods

| Member | Description |
| --- | --- |
| `burst(at?: number)` | Splits the beam from arc-length fraction `at` (`0`–`1`, measured clockwise from the start of the top edge). Without `at` it splits from the lead beam. Does nothing under reduced motion or before layout. |
| `bursting: boolean` (read-only) | `true` while a split is in flight (about 0.9 s at `speed=1`). |

### Events

| Event | Detail | Fires |
| --- | --- | --- |
| `ane-beam-burst` | `{ at }` | When a click or `burst()` splits the beam; `at` is the start position as a `0`–`1` fraction. Bubbles and is composed. |

### CSS custom properties

| Property | Default | Description |
| --- | --- | --- |
| `--ane-beam-radius` | `16px` | Host corner radius when `radius` is not set (`radius` writes this property). |

### Parts

| Part | Description |
| --- | --- |
| `content` | Wrapper around the slotted content. |

To register under another tag name, import `defineBeamBorder` and call `defineBeamBorder('my-tag')`.

## Accessibility

- The element adds no role or label; the slotted content keeps its own semantics. The canvas is `aria-hidden` and ignores pointer events, so clicks reach the content.
- Keyboard focus inside the element pulls the beam to the focused control, so focus is as visible as hover. This is decoration, not a focus ring: keep your own `:focus-visible` styles.
- Reduced motion: a static ring that blends from `color` to `accent` and back, plus a soft highlight that jumps (without travel) to the point nearest the pointer or focused control. Clicks do not burst and `burst()` does nothing, so `ane-beam-burst` does not fire.

## Performance

- Canvas 2D, sized to the element plus a glow margin, at up to 2× device pixel ratio. The outline is rebuilt only when the element resizes (`ResizeObserver`) or `radius` / `thickness` change.
- While animating, every frame redraws the track and, per beam, a two-pass (glow + core) tail of 48 short stroked segments plus a radial-gradient head. Four beams is roughly 400 strokes a frame.
- Under reduced motion it draws only when something changes (pointer target, focus or an attribute).
- One passive `pointermove` listener on the window per element, removed when the element disconnects.
