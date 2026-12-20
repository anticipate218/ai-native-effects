# Wax Seal (`<ane-wax-seal>`)

Glossy poured sealing wax rendered in WebGL2. A brass die presses a bevelled monogram and border into the wax, a studio softbox reflected in the surface follows the pointer, and a click (or Enter / Space) cracks the seal into three shards. It can melt back into a molten dome and be stamped again.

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

Listen for the seal being opened:

```ts
const seal = document.querySelector('ane-wax-seal')!;
seal.addEventListener('ane-wax-seal-change', (e) => {
  if ((e as CustomEvent<{ state: string }>).detail.state === 'broken') openInvitation();
});
```

## Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `monogram` | 1–3 characters | `A` | Monogram engraved in the centre of the die. |
| `motif` | `wreath` · `ring` · `star` · `none` | `wreath` | Border engraved around the monogram: laurel wreath, beaded ring, sunburst or none. |
| `state` | `molten` · `stamped` · `broken` | `stamped` | Seal lifecycle state. |
| `color` | any CSS color | `#8f1d24` | Wax colour. |
| `accent` | any CSS color | `#e4b96b` | Colour of the metallic rubbing on the raised engraving. |
| `gold` | `0`–`1` | `0.45` | How much metallic rubbing sits on the raised engraving. |
| `gloss` | `0`–`1` | `0.68` | Surface gloss: sharper, brighter softbox reflections. |
| `duration` | `100`–`4000` ms | `650` | Length of the stamp, melt and fracture transitions. |
| `interactive` | `true` · `false` | `true` | Pointer-driven light, press feedback, and click / Enter / Space to stamp or break (the host then acts as a button). |
| `seed` | `0`–`9999` | `1` | Deterministic seed for the puddle outline and the cracks. |
| `quality` | `0.3`–`1.5` | auto | Render resolution multiplier (steps down on slow frames). |
| `label` | string | auto | Accessible label (default: "Wax seal V, sealed"). |
| `size` | CSS length | `220px` | Width and height (`--ane-size`). |
| `speed` | `0`–`5` | `1` | Animation time scale. |
| `motion` | `auto` · `reduce` · `full` | `auto` | Reduced-motion override. |

## JavaScript API & Events

- `el.stamp()` — presses the die: the molten dome flattens into the stamped seal.
- `el.break()` — cracks the seal into three shards (`state="broken"`).
- `el.reset()` — melts the seal (or its shards) back into a molten dome (`state="molten"`).
- `el.state`, `el.webgl`, `el.frames` — live state; `el.stamped` and `el.cracked` report transition progress (0–1).
- `ane-wax-seal-change` — fired when a click, Enter or Space changes the state (`detail: { state }`): molten → stamped → broken → stamped.

## How it works

- **Die face**: the engraving is painted crisply in Canvas 2D (512 × 512), turned into a heightfield with an exact Euclidean distance transform (a steep wall that rounds over into a flat, slightly crowned top), paired with a wide blur of itself for cavity shading, and uploaded as an RG16F texture with a box-filtered mip chain.
- **Surface**: one fragment shader evaluates the wax height (a molten lens, or the squeezed lip with faint flow ripples around the circular die impression, with the engraving standing proud), takes normals from central differences one device pixel apart, and lights it like a product shot: a key softbox and a dimmer fill reflected with Fresnel, a room reflection, wrapped diffuse with light scattering through thin wax, cavity and die-wall occlusion, and gold rubbed onto the tops of the engraving.
- **Pointer as lamp**: the key light comes from the pointer's side at a fixed height, so the reflections slide around the rim and the bevels as the pointer circles the seal, while the flat field never turns into a mirror.
- **Melting**: as the seal melts, the relief is read from blurrier mip levels while its height sinks into the dome, so the engraving softens and flows away instead of fading out.
- **Fracture**: three crack rays with sharp kinks split the seal; each shard drifts out along its bisector with a slight turn, gets a bevelled broken edge and throws its own contact and cast shadow, so the cracks reveal the paper (or a ribbon) underneath.
- Rendering stops while nothing changes, and slow devices step the resolution down.

## Accessibility & Reduced Motion

- While `interactive`, the host gets `role="button"`, `tabindex="0"` and an `aria-label` such as "Wax seal V, sealed" (a `role`, `tabindex` or `aria-label` you set yourself is kept); Enter and Space advance the state like a click. The canvas carries `role="img"` with the same label, which `label` overrides.
- Under `prefers-reduced-motion: reduce` (or `motion="reduce"`), state changes snap immediately and pointer movement does not redraw the seal.
- When WebGL2 is unavailable, a static Canvas 2D seal is drawn instead.
