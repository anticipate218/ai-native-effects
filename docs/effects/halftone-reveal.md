# Halftone Reveal · `<ane-halftone-reveal>`

<img src="../../site/public/media/halftone-reveal.gif" width="480" alt="Halftone Reveal preview">

A print-style reveal for generated or loading images. The picture starts as a halftone screen; the dots swell, merge into a mosaic of the picture's own colours and resolve into the full image. It makes "the image is arriving" feel like a deliberate step instead of a blank box popping into a finished picture.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/halftone-reveal.html)** · [中文文档](../zh-CN/effects/halftone-reveal.md)

## When to use it

- Presenting an image-generation result the moment it lands.
- Driving the reveal from real progress (upload, diffusion steps, streaming decode) with `progress`.
- Hero or gallery images that should arrive with some ceremony; `hover` lets people peek through the screen.
- Not for tiny thumbnails: below roughly 10 cells across, the screen reads as noise.

## Install

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/halftone-reveal.js"></script>
<ane-halftone-reveal src="/result.jpg" alt="A lighthouse at dusk"></ane-halftone-reveal>
```

```ts
import 'ai-native-effects/halftone-reveal';
```

Without `src` it shows a procedural aerial scene (change it with `seed`), which is handy for placeholders and demos.

Drive it from your own progress:

```ts
const el = document.querySelector('ane-halftone-reveal')!;
el.progress = 0;                     // app-driven from now on
onStep((done, total) => (el.progress = done / total));
el.addEventListener('ane-halftone-complete', () => console.log('revealed'));
el.progress = null;                  // back to autoplay (restarts it)
```

## API

### Attributes

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `src` | URL | procedural scene | Image to reveal. Must be same-origin or served with CORS for the WebGL path. |
| `alt` | string | `Halftone image` | Accessible description of the image. Falls back to `label`. |
| `progress` | `0`–`1` | *(absent)* | When present the app drives the reveal (eased towards the value); when absent it autoplays. |
| `duration` | ms | `2600` | Autoplay reveal length. |
| `delay` | ms | `400` | Autoplay hold on the halftone before the reveal starts. |
| `loop` | boolean | off | Repeat the autoplay, pausing 1.8 s on the full image. |
| `cell` | `3`–`80` (CSS px) | `10` | Screen pitch. |
| `angle` | degrees | `45` (`0` for `cmyk`) | Screen angle. |
| `shape` | `dot` `line` `square` | `dot` | Screen element shape. |
| `ink` | `mono` `duotone` `color` `cmyk` | `mono` | `mono`: one ink on paper. `duotone`: `color` ink on `accent` paper. `color`: dots in the picture's colours on dark paper. `cmyk`: four-plate process screen. |
| `softness` | `0`–`1` | `0.15` | Dot edge softness. |
| `background` | CSS color | `#f4f1ea` (`#0e0f13` for `color`, `accent` for `duotone`) | Paper colour. |
| `color` | CSS color | `#16161a` | Ink colour for `mono` / `duotone`. |
| `accent` | CSS color | `#ff4f7b` | Second ink (the paper) for `duotone`. |
| `hover` | boolean | off | Reveal a soft spot under the pointer. |
| `radius` | `10`–`2000` (CSS px) | `120` | Hover spot radius. |
| `ratio` | `16/9`, `4:3`, `1.5` | the image's own ratio, else `16/9` | Aspect ratio, clamped to `0.25`–`6`. |
| `seed` | integer | `7` | Procedural scene seed (only when there is no `src`). |
| `size` | CSS length | `100%` | Width; the height follows the aspect ratio. |
| `speed` | `0`–`5` | `1` | Time scale; also scales `duration` and `delay`. |
| `motion` | `auto` `reduce` `full` | `auto` | `auto` follows `prefers-reduced-motion`. |

### Properties and methods

| Member | Description |
| --- | --- |
| `progress: number \| null` | Mirrors the attribute; `null` removes it and restarts the autoplay. |
| `value: number` (read-only) | The currently displayed reveal, `0`–`1`. |
| `webgl: boolean` (read-only) | `true` on the WebGL path, `false` on the 2D fallback. |
| `replay()` | Restarts the autoplay and re-arms the completion event. |

### Events

| Event | Detail | Fires |
| --- | --- | --- |
| `ane-halftone-complete` | `{ ink }` | When the displayed reveal reaches `1`. Bubbles and is composed. Re-arms if the reveal drops below `1` again. |

### CSS custom properties

| Property | Default | Description |
| --- | --- | --- |
| `--ane-size` | `100%` | Width (set by `size`). |
| `--ane-halftone-radius` | `14px` | Corner radius. |

To register under another tag name, import `defineHalftoneReveal` and call `defineHalftoneReveal('my-tag')`.

## Accessibility

- The canvas has `role="img"` with `alt` (or `label`, else "Halftone image") as its accessible name.
- A visually hidden `role="progressbar"` labelled "Image reveal" reports the reveal as `0`–`100`.
- Reduced motion: autoplay shows the full image immediately, `progress` jumps without easing and the hover spot snaps on and off. `ane-halftone-complete` still fires.

## Performance

- WebGL2, one full-screen triangle and one draw call per frame. A frame is drawn only when something changed: the reveal value, the hover spot or an attribute. A finished, idle reveal does not redraw (the per-frame check still runs while the element is on screen).
- The image is uploaded once as a mipmapped texture. The procedural scene is baked once into a texture sized to the displayed width (rounded up to 512 px steps, 512–4096, capped by `MAX_TEXTURE_SIZE`); it re-bakes only when the element grows past the bake.
- The drawing buffer follows the element size at up to 2× device pixel ratio.
- Fallback without WebGL2: an unrotated round-dot screen drawn on a 2D canvas from a ~160 px sample of the image, then a fade. `shape`, `angle`, `softness` and `cmyk` are ignored there, and without `src` it fades in a plain gradient instead of the procedural scene. Cross-origin images without CORS also use this path, as a plain fade.
