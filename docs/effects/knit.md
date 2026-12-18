# Knitwear · `<ane-knit>`

<img src="../../site/public/media/knit.gif" width="640" alt="Knitwear: a personalised-knitwear landing page for a fictional label; on the right, a red sweater swatch with green Fair Isle crosses and lozenges and WARM knitted in cream; the cursor presses into the wool, which dents and is dragged, then springs back; the visitor types COZY and clicks Knit it, the swatch unravels from the top down to below the word and knits back up with COZY, then the same happens back to WARM">

**Your words, knitted into a wool sweater.** The text is knitted into **stockinette** fabric in a contrast yarn, framed by **Fair Isle yokes**, scattered snowflakes or stripes. The panel **knits itself row by row**: the carriage runs back and forth and every new stitch is pulled up out of the one below. **Press** the wool and it gives (the stitches stretch apart around your finger), **drag** it and it follows, let go and it **springs back**. Change the text and the fabric **unravels down to the first row that changes**, then knits the new rows back on, just as a real sweater would have to be undone. Every V of every stitch is drawn live: round, twisted plies, fuzzy edges, dark gaps between the loops.

**[Open the playground →](https://anticipate218.github.io/ai-native-effects/effects/knit.html)** · [中文文档](../zh-CN/effects/knit.md)

## Install

```html
<!-- CDN, no build step -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/knit.js"></script>
```

```bash
npm install github:anticipate218/ai-native-effects
```

```ts
import 'ai-native-effects/knit';
```

## Usage

```html
<!-- A winter hero panel: knits itself when it scrolls into view -->
<ane-knit text="STAY|WARM" style="height: 420px; border-radius: 22px"></ane-knit>

<!-- Personalisation: start finished, re-knit when the customer types a new word -->
<ane-knit id="swatch" text="WARM" trigger="instant" stitch="14"></ane-knit>
<input id="word" maxlength="6" value="WARM">

<!-- Nordic navy with snowflakes, finer stitches -->
<ane-knit text="LET IT|SNOW" motif="snow" color="#1f2f4d" contrast="#efe9dc" accent="#b8442f" stitch="12"></ane-knit>

<!-- A knitted progress bar: your app decides how much is knitted -->
<ane-knit text="UPLOADING" motif="stripes" progress="0" style="height: 160px"></ane-knit>
```

```ts
const swatch = document.querySelector('ane-knit')!;
await swatch.knit('COZY');          // unravels to the first changed row, knits COZY back on
swatch.addEventListener('ane-knit-done', (e) => console.log('knitted', e.detail.text));
await swatch.unravel();             // takes the whole panel off the needles
swatch.setAttribute('progress', '0.6');   // or let the app drive it
```

The element is a block that fills its width; give it a height (`min-height`, `size` or your layout) and a `border-radius` if you like: the fabric is clipped to it. Where nothing is knitted yet the element is transparent, so your page background shows through. Content you put inside sits on top of the fabric.

The text is centred and as large as fits (the 5 × 7 letters are scaled up by whole stitches). Every word has to fit on one line at the smallest size, so for a long word in a narrow panel the element **knits finer** (`stitch` is the largest stitch it uses, down to 8 px). When a new text needs a different gauge, the whole panel is unravelled and knitted again.

## API

| Attribute | Values | Default | Description |
| --- | --- | --- | --- |
| `text` | text | none | The knitted text. `\|` or a newline starts a new line; long lines wrap at spaces. Letters A–Z (accents dropped, lower case knitted as upper case), digits and `. , ! ? ' - + : / & ♥ ★ ❄` (`*` is a snowflake too). Other characters are skipped. |
| `color` | colour | `#a8242c` | The main yarn. |
| `contrast` | colour | `#f1e6d0` | The text yarn (also the dots and hearts of the motifs). |
| `accent` | colour | `#1d4a3b` | The motif yarn. |
| `motif` | `fairisle` `snow` `stripes` `none` | `fairisle` | Fair Isle yokes above and below the text (the tallest that fits: pines and snowflakes, crosses and lozenges, zigzags, small diamonds) with sparse dots in between; scattered snowflakes; two-row stripes; or plain fabric. Motifs always leave two stitches of air around the letters. |
| `stitch` | `8`–`48` (CSS px) | `18` | Stitch width (rows are 0.72 of it). A long word in a narrow panel knits finer. |
| `fuzz` | `0`–`1` | `0.5` | Stray fibres: a soft halo over the gaps and ragged yarn edges. |
| `give` | `0`–`2` | `1` | How far the wool gives under the pointer. `0`: no dent, no drag. |
| `duration` | `400`–`20000` (ms) | `2800` | Time to knit the whole panel. Re-knitting part of it takes that part of the time; unravelling runs 2.4 times faster. |
| `trigger` | `view` `manual` `instant` | `view` | `view` knits when the panel first scrolls into view; `manual` waits for `knit()`; `instant` starts finished (later text changes still unravel and knit). |
| `progress` | `0`–`1` | none | When present, your app decides how much is knitted (the front moves there at knitting speed). Remove it to knit the rest. |
| `label` | text | the text | Accessible description of the panel (default: "Knitted text: …"). |
| `quality` | `0.3`–`1` | `1` | Render scale (also lowered automatically on slow devices). |
| `speed` | `0`–`5` | `1` | Time scale of the knitting. The pointer always reacts in real time. |
| `seed`, `motion`, `size` | | `5`, `auto`, `320px` | Pattern and stitch irregularity seed, reduced motion, minimum height. |

| Member | Description |
| --- | --- |
| `knit(text?)` | Knits the panel. With `text`, sets it first: the fabric unravels down to the first changed row and knits back. Resolves when done. |
| `unravel()` | Unravels the whole panel. Resolves when the last stitch is gone. |
| `phase` | `'knitting'`, `'unravelling'` or `'idle'`. |
| `knitting`, `knitted` | Whether stitches are moving; the fraction knitted (`0`–`1`). |
| `chart` | Columns, rows, the palette index of every stitch and where the text landed. |
| `webgl` | Whether WebGL2 is running. |
| `ane-knit-done` | Event (bubbles, composed) when the panel is fully knitted; `detail.text`. |
| `::part(content)` | The layer that holds your content. |

## How it works

- **The chart** is laid out on the CPU for the panel's grid of stitches (a column per `stitch` px, a row per 0.72 of that, half a stitch running off each edge): the text in a 5 × 7 pixel font drawn for this project, at the largest whole-stitch scale that fits, centred; then the tallest Fair Isle yoke that still leaves room (mirrored at the hem, repeats centred so the band is symmetric), dots, snowflakes or stripes, never closer than two stitches to the letters. One byte per stitch goes into a small texture.
- **Stitches** are drawn by one fragment shader. Each stitch is a V of two slanted legs of yarn (stretched ellipses): a leg starts at the bottom of its cell, where it comes out of the stitch below, and climbs into the row above, where it dives under that row's stitch. Every pixel checks the legs of six candidate stitches (its row and the rows above and below, its column and the nearer neighbour), keeps the two frontmost by a depth that brings the lower ends forward, and shades them like round, twisted yarn: a normal across the leg, soft light from the top left, occlusion where the ends dive into the fabric, slanted ply grooves, fine fibre noise and a ragged edge. The holes show the dark back of the fabric. Each stitch is a little irregular (position, lean, thickness, tone), seeded.
- **Knitting** is a front that moves through the stitches in knitting order: from the bottom row up, left to right then right to left. A stitch the front passes grows out of the stitch below, from its bottom tip, with a small overshoot, over 160 ms; unravelling plays it backwards. A new text is compared with the chart on show: the first changed stitch in knitting order is the lowest point the fabric must be undone to. Stitches before it are never touched; the front backs down to it, the chart is swapped, and the front knits back up.
- **The pointer** dents the wool: around it the fabric is magnified (stitches pulled apart) while the yarn keeps its thickness (measured from the screen-space derivatives of the distortion), and the hollow is shaded. A press deepens the dent and a drag pulls the fabric along with a soft limit; springs bring it back with a wobble.

## Accessibility and performance

- The canvas is an image with a label: `label`, or "Knitted text: …" from `text`. Content you put inside stays normal, accessible DOM on top.
- Touch: `touch-action: pan-y`, so a sideways drag pulls the wool and a vertical swipe still scrolls the page. A mouse dents on hover; touch and pen only while pressed.
- Reduced motion: no knitting animation (the finished fabric shows at once, text changes switch in one step, `knit()` and `unravel()` resolve at once), no dent or drag. Changes made while the panel is out of view also apply at once.
- One full-panel pass, drawn only while something moves: knitting, unravelling, the pointer or its springs. A finished panel with nobody touching it costs nothing, and it pauses off screen. The render scale is capped (DPR ≤ 1.5, about 1.4 MP), starts at 40 % resolution on software renderers and steps down after eight slow frames.
- Without WebGL2 the finished fabric is drawn once with Canvas 2D in flat yarn colours (no knitting, no pointer).
