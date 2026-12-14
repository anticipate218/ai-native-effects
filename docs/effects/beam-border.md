# Beam Border `<ane-beam-border>`

<img src="../../site/public/media/beam-border.gif" width="480" alt="Beam Border preview: a pricing section where a beam circles the Pro plan, follows the cursor round a corner and splits in two on click">

A comet-tailed beam that circles the rounded border of any card or button. It moves along an arc-length parameterised outline, so it keeps the same on-screen speed through the corners. Bring the pointer (or keyboard focus) close and the beam springs to the nearest point on the border, gathering into a pool of light that follows you round the corners and lights up the card beneath it. Click and it splits in two, races round both sides and flashes the whole border once where the halves meet, then re-forms and sets off again. It marks the one element on screen that is recommended, live or worth acting on, without changing the layout.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/beam-border.html)** · [中文文档](../zh-CN/effects/beam-border.md)

## When to use it

- The recommended plan in a pricing table: the beam pulls towards the cursor, and the split-and-flash confirms the click on "Choose plan".
- The primary call to action in a hero or an empty state (wrap the button; `radius="999"` gives a pill).
- A card that is live or busy: an agent step, a running job, a response still streaming.
- Not for dense lists or tables: several beams moving at once compete for attention. Use one per view.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/beam-border.js"></script>
<ane-beam-border radius="18" glow="0.8">
  <article class="plan">…</article>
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
console.log(el.position);              // where the lead beam is, 0..1
```

## API

### Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `color` | any CSS color | `--ane-primary`, else `#7c5cff` | Beam head colour. Just behind the head the core runs white-hot. |
| `accent` | any CSS color | `--ane-accent`, else `#5ef2ff` | Beam tail colour; the tail fades from `color` to `accent`. |
| `track` | CSS color or `none` | `rgba(255,255,255,0.08)` | Static border drawn under the beam. `none` hides it. |
| `radius` | `0`–`999` (CSS px) | the host's `border-radius`, else `16` | Corner radius. Clamped to half the shorter side, so `999` makes a pill. |
| `thickness` | `0.5`–`8` (CSS px) | `2` | Line width. The halo around the beam is up to 10× this wide. |
| `length` | `0.05`–`0.9` | `0.28` | Tail length as a fraction of the perimeter. A parked beam keeps 22% of it on each side of the head. |
| `beams` | `1`–`4` | `1` | Cruising beams, spaced evenly round the border. A burst always uses two. |
| `glow` | `0`–`1` | `0.6` | Strength of the halo and of the light the head throws on the card. `0` leaves the line and a faint glow. |
| `attract` | `0`–`2000` (CSS px) | `120` | Pointer attraction radius, measured from the border. Inside the element always attracts. `0` disables following (pointer and focus). |
| `burst` | `on` `off` | `on` | Split the beam on click. |
| `speed` | `0`–`5` | `1` | Time scale. At `1` a beam laps the border every 4 s; `0` freezes it. |
| `motion` | `auto` `reduce` `full` | `auto` | `auto` follows `prefers-reduced-motion`. |

`radius`, `thickness` and `attract` take a plain number or a `px` value (`radius="18"` and `radius="18px"` are the same).

### Properties and methods

| Member | Description |
| --- | --- |
| `burst(at?: number)` | Splits the beam from arc-length fraction `at` (`0`–`1`, measured clockwise from the start of the top edge). Without `at` it splits from the lead beam. Does nothing under reduced motion or before layout. |
| `bursting: boolean` (read-only) | `true` while a split is in flight (about 1.2 s at `speed=1`). |
| `position: number` (read-only) | The lead beam's head as a fraction of the perimeter (`0`–`1`, clockwise from the start of the top edge). |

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

## Behaviour

- **Cruise.** One beam (or up to four) laps the border clockwise at constant speed. A beam the pointer let go of keeps the direction it was last moving in.
- **Attract.** Within `attract` px of the border (or anywhere inside the element) the lead beam springs, the short way round, to the border point nearest the pointer. Its tail shortens with its speed, so a parked beam gathers into a symmetric pool of light that slides along the edge and round the corners as you move; the head and its light grow a little brighter while it is held.
- **Burst.** A click splits the beam at the border point nearest the click: two comets race round both sides (0.65 s), meet on the far side and flash the whole border once (0.56 s). The light gathers back into one beam where they met and sets off clockwise again.

## Accessibility

- The element adds no role or label; the slotted content keeps its own semantics. The canvas is `aria-hidden` and ignores pointer events, so clicks reach the content.
- Keyboard focus inside the element pulls the beam to the focused control, so focus is as visible as hover. This is decoration, not a focus ring: keep your own `:focus-visible` styles.
- Reduced motion: a static ring that blends from `color` to `accent` and back, plus a soft highlight that jumps (without travel) to the point nearest the pointer or focused control. Clicks do not burst and `burst()` does nothing, so `ane-beam-burst` does not fire.

## Performance

- Canvas 2D, sized to the element plus a glow margin (enough for the light spill, `26 + 10 × thickness` px), at up to 2× device pixel ratio. The outline is rebuilt only when the element resizes (`ResizeObserver`) or `radius` / `thickness` / `glow` change.
- While animating, every frame redraws the track and, per beam, a three-pass tail (haze and glow at 24 segments, core at 48) plus two radial gradients (the head and its light spill): about 100 short strokes per beam.
- The glow paints outside the element as ink overflow: the internal canvas layer uses layout containment (`contain: layout`), so it never adds scrollable overflow to the page, even when the element sits against the viewport edge.
- Under reduced motion it draws only when something changes (pointer target, focus or an attribute).
- One passive `pointermove` listener on the window per element, removed when the element disconnects.
