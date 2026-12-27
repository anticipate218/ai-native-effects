# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.31.1] - 2026-12-27

### Fixed

- `<ane-snow-globe>`: shaking by hand now lifts the same snow on a slow device as on a fast one (the hand, the globe and the water are simulated in 60 Hz slices, including the pointer moves a slow frame merges), and `ane-snow-globe-shake` / `-settle` now also fire for a gentler shake that sends a good part of the snow up without a hard jolt. Before, such a shake, or any vigorous shake below about 17 fps, lifted hundreds of flakes without either event.

## [0.31.0] - 2026-12-26

### Added

- `<ane-snow-globe>` (Snow Globe, UI FX): a glass snow globe on a turned wooden base with an engraved brass plate, in WebGL2. Pick it up and shake it: snow lifts off the roofs and the ground, fills the water and settles back over `settle` seconds, collecting along the outlines of whatever stands inside: a lit log cabin with a snowman and lamp (`scene="cabin"`), a decorated tree (`tree`), a pine forest (`pines`), golden characters (`figure`) or your own picture (`src`). Every flake has a rest spot and returns to it; a shake flings it into its own part of the water, carried by a turning body of water, eddies and churn. The glass magnifies the middle, fringes and cools the edge and reflects a framed window. Drag it (a spring to the hand, jerks raise a blizzard, a small hop on the table), or click, press Enter, Space or the arrows to shake; `shake()`, `calm()`, `energy`, `airborne`, `settled`, `globe`, `offset`; events `ane-snow-globe-shake` and `ane-snow-globe-settle`. Also `plate`, `base` (walnut, oak, ivory, onyx), `flakes`, `glitter`, `ambient`, `snow`, `sky`, `glow`, `intro`, `interactive`, `label`, `seed`. Reduced motion shows stills; a 2D fallback without WebGL2. Playground and a Hollowpine & Co. winter gift-shop scene.

## [0.30.1] - 2026-12-25

### Fixed

- `<ane-foil-balloons>`: a balloon dragged or flung towards the side of the element now stops at its edge, bouncing a little, instead of being cut off by the canvas.

## [0.30.0] - 2026-12-25

### Added

- `<ane-foil-balloons>` (Foil Balloons, UI FX): a number or word as inflated foil balloons on curling satin ribbons, in WebGL2. A–Z, 0–9, `! ? & + - ♥ ★` are a single-line balloon alphabet, other characters use a heavy system font (`text`, `|` for new lines, up to 16). Each glyph is inflated from its outline: a heat-sealed flange, a Poisson dome (straight strokes come out round), seam puckers, long folds, crimp marks and the Worley crease plates of an empty bag, all precomputed as slopes. The shader turns them with each balloon and reflects a procedural photo studio with the foil tint (`color`: gold, silver, rose, champagne, sapphire, ruby, emerald, pink, onyx, holo, CSS colours or a per-character list; `ambient` for the room), widening softbox edges where the reflection turns fast. Balloons drift (`float`), puff up one after another when first seen or with `inflate()` / `deflate()` / `inflate`, dent when clicked (`poke()`), give way to the pointer, can be dragged and spring back, and push their neighbours; only changed characters puff up again when the text changes. Also `ribbon`, `crinkle`, `shadow`, `gap`, `intro`, `interactive`, `label`, `seed`; `state`, `inflation`, `balloons`; events `ane-foil-balloons-change` and `ane-foil-balloons-poke`. Reduced motion shows them full and still and switches instantly; a 2D fallback without WebGL2. Playground and a Nightjar Rooftop New Year's Eve scene.

## [0.29.0] - 2026-12-22

### Added

- `<ane-string-lights>` (String Lights, UI FX): festoon string lights for a night hero, in Canvas 2D. Strings (`strings`, `layout="canopy"`) swag across the top band at different depths, or a curtain of strands hangs from the top edge (`layout="curtain"`); bulbs are clear G40 globes, amber Edison teardrops or copper-wire fairy LEDs (`bulb`), in one colour or several alternating ones (`color`), with `wire`, `bulb-size`, `spacing` and `sag`. Every string is a Verlet rope tethered to its fixed ends (long-range attachments) with bulbs hanging as pendulums; it settles into an exact rest pose, swings when touched and snaps back so the simulation can stop. A periodic breeze with gusts (`sway`) and the light patterns (`pattern`: `steady`, `twinkle`, `chase`, `wave`) repeat exactly every 12 s. Strings are seen through a thin lens: far ones melt into bokeh discs that dim as they grow and warm as they dim (`blur`), and `focus` racks smoothly between the nearest and the farthest string; `glow` sets the halos and a low-resolution haze. A moving mouse brushes the strings, a press grabs a wire or a bulb and pulls it as far as the wire allows, and a tap (or `pluck(x, y, strength)`) flicks a string while the nearest bulbs flicker like a loose contact. `power`, `switchOn()`, `switchOff()` and `toggle()` run the current along each string, warming every filament up from red (a few cold bulbs stutter) or letting them cool; event `ane-string-lights-change`. Also `lit`, `swinging`, `focusDepth`, `bulbs`, `bulbCount`, `stringCount`, `interactive`, `label`, `seed`. Reduced motion: a still, steady glow, instant switching and no pointer effects; nothing is redrawn while nothing changes, transitions started or running off-screen finish at once, and the canvas lowers its resolution if frames run slow. Playground and a Lamplight Yard winter night-market scene (brush, pull and release, switch off and on with a rack focus).

## [0.28.0] - 2026-12-21

### Added

- `<ane-bookshelf>` (Bookshelf, UI FX): a row of real CSS 3D books on a wooden shelf. Every child element is a book: `data-title`, `data-author`, `data-color`, `data-ink`, `data-style` (`cloth` foil-stamped cloth, `leather` with raised bands, `jacket` two-tone dust jacket, `paper` paperback), `data-motif`, `data-cover`, `data-width` and `data-height` dress the spine and cover, and the element itself becomes the first page. Hover (or keyboard focus) nudges a book forward; a click, Enter or `open(i)` hooks it off the shelf by its spine, slides it out, turns its cover to you, enlarges it and swings the cover open on the page, in one continuous path that closing runs backwards. The neighbour falls into the gap like a rigid rod and comes to rest against the next book or a bookend; the returning book pushes it upright. Spines are typeset by measurement (one line, two lines on thick spines, or shrunk; surnames only where they fit), every face is shaded from a lamp as the book turns, the endpaper carries a trellis print and an optional "Ex libris" bookplate (`plate`), and books are built at their open size so the open page renders 1:1 with crisp text. Attributes `book-height`, `open-scale`, `duration`, `tilt`, `parallax`, `lean`, `bookends`, `wall`, `wood`, `foil`, `open`, `label`, `seed`; `close()`, `toggle()`, `state`, `openIndex`, `progress`, `books`, `leans`; event `ane-bookshelf-change`. Spines are real buttons with roving arrow-key focus, focus moves into the page and back, Escape or a click beside the book closes it, and reduced motion opens and closes at once. Playground and a Marginalia bookshop scene (staff picks, add to bag from inside the book).

## [0.27.0] - 2026-12-20

### Added

- `<ane-wax-seal>` (Wax Seal, UI FX): glossy poured sealing wax rendered in WebGL2. A brass die presses a bevelled engraving into the wax (a 1–3 character serif monogram inside a laurel wreath, beaded ring, sunburst or no border): the die face is painted in Canvas 2D, turned into a heightfield with an exact distance transform and uploaded as a mipmapped RG16F texture. Product-shot lighting: a key softbox that follows the pointer and a fill, both reflected with Fresnel, light scattering through thin wax, cavity and die-wall occlusion, gold rubbed onto the raised engraving, and a warm contact and cast shadow on the paper. A click, Enter or Space cracks the seal into three shards with kinked brittle cracks, bevelled broken edges and their own shadows; `reset()` melts it back into a molten dome (the engraving softens through blurrier mip levels) and `stamp()` presses it again. Attributes `state` (`molten` | `stamped` | `broken`), `monogram`, `motif`, `color`, `accent`, `gold`, `gloss`, `duration`, `interactive`, `seed`, `quality`, `label`; event `ane-wax-seal-change`; button semantics while interactive, reduced-motion state snap, no redraws while idle, and a Canvas 2D fallback. Playground and a Maison Vélin invitation scene (envelope with flap, ribbon and seal).

## [0.26.0] - 2026-12-18

### Added

- `<ane-knit>` (Knitwear, UI FX): your words knitted into a wool sweater, in WebGL2. The text (`text`, `|` for new
  lines) is knitted in a contrast yarn into stockinette fabric with a 5 × 7 pixel font, centred and as large as fits,
  framed by Fair Isle yokes (the tallest that fits: pines and snowflakes, crosses and lozenges, zigzags, small
  diamonds), scattered snowflakes or stripes (`motif`), in three yarns (`color`, `contrast`, `accent`). Every
  stitch is a V of two legs of round, twisted, slightly fuzzy yarn (`fuzz`, `seed`) drawn live by one shader. The
  panel knits itself row by row in carriage order when it scrolls into view (`duration`, `trigger="view"`), waits
  for `knit()` (`trigger="manual"`) or starts finished (`trigger="instant"`); `progress` lets an app drive it like
  a progress bar. A new text (attribute or `knit(text)`) unravels the fabric down to the first changed stitch in
  knitting order and knits the new rows back on; if a long word needs finer stitches (`stitch` is the largest), the
  whole panel is re-knitted at the new gauge. The wool dents under the pointer (stitches stretch apart while the
  yarn keeps its thickness), a press deepens the dent and a drag pulls the fabric, which springs back with a
  wobble (`give`). `unravel()`, `phase`, `knitted`, `chart` and the `ane-knit-done` event complete the API.
  Reduced motion: the finished fabric at once, no dent. Draws only while something moves; without WebGL2 a flat
  Canvas 2D drawing of the finished fabric shows.

## [0.25.0] - 2026-12-17

### Added

- `<ane-caustics>` (Caustics, UI FX): sunlit water seen from above, in WebGL2. A swell of seven wave trains
  (`waves`, `scale`, `seed`; it repeats exactly every 10 s, so it loops seamlessly) focuses the sunlight into a
  web of caustics on the floor: a dense mesh of light is refracted through the surface and every triangle adds
  its exact area ratio to a light texture, so converging light draws bright lines (`depth` sets how sharp,
  `light` how strong). The floor, painted once with Canvas 2D, is a mosaic of tiles with a tone of their own
  (`tile`, `floor`) with optional lane lines ending in a T (`lanes`) and lettering laid in accent tiles
  (`mark`, `accent`), or any CORS image (`src`, `alt`). It wobbles under the swell through view refraction,
  and the water colour (`color`) is exact over flat water. Steep ripples glitter (`glints`). The pointer leaves a
  wake and a click, tap or `drop(x, y, strength)` splashes rings, simulated on a damped wave-equation grid in
  real time (`ripple`, `rain`, `rippling`); walls (`edges="walls"`) reflect them and cast a narrow, soft-edged
  shadow, open water (`edges="open"`) lets them run out. The last faint ripples fade out instead of being cut
  off. Touch keeps vertical scrolling (`touch-action: pan-y`). Reduced motion: still water, drawn once. The
  first frame is drawn as soon as the element has a size; with a still swell it stops drawing once the ripples
  settle. Without float render targets there are no ripples; without WebGL2 a tinted, painted floor shows.

### Fixed

- Recordings: `npm run capture` now starts each scene on the 16 ms grid on which Playwright's fake clock fires
  animation frames, so the scene's timers, the frames and the screenshots keep the same phase on every run and
  re-recording an effect reproduces it (before, the phase depended on page-load time and fast interactions such
  as ripples came out slightly different each time).

## [0.24.0] - 2026-12-16

### Added

- `<ane-exploded-stack>` (Exploded Stack, UI FX): an interface that comes apart into its layers, in CSS 3D.
  Each child element is one layer of a real, interactive UI (bottom first). On `trigger="hover"` (pointer, keyboard
  focus or a tap), `scroll` (scrubbed as the stack reaches the middle of the viewport) or `manual` (`exploded`,
  `progress`, `explode()` / `collapse()` / `toggle()`, which resolve when settled) the stack turns to an
  axonometric view (`tilt`, `twist`, `perspective`) and the layers lift apart by `gap`, peeling from the top and
  landing bottom-up (`stagger`), each on a glass sheet (`sheets`) with a light sweep, above a dotted floor (`floor`).
  Leader-line callouts (`callouts`, from `data-label` / `data-note` / `data-anchor`) stay pinned to the layers;
  hovering, focusing or clicking one, or `inspect(i)`, lifts and outlines that layer and dims the rest. The pointer
  turns the exploded view (`parallax`). Every layer's `matrix3d()` is computed in JS and the exploded pose is fitted
  to the element across the whole parallax range; flat, the layers get plain 2D transforms, so the UI is pixel-exact
  and crisp. Events: `ane-stack-change`, `ane-stack-inspect`. Reduced motion: instant switches, no parallax or float.

## [0.23.0] - 2026-12-15

### Added

- `<ane-fog-glass>` (Fog Glass, UI FX): a hero background seen through a fogged-up window, in WebGL2.
  The pointer (on hover, or while pressed with `wipe="drag"`; touch and pen while in contact) wipes the glass
  clear and the scene comes through sharp; the fog condenses back over `regrow` seconds in uneven speckles. Under
  fog only scattered light comes through: frost (`blur`), halos round bright lights and a milky veil in the `tint`
  colour (`fog`). Wipe edges carry a wet rim that bends the view; condensation `beads` and `drips` are small lenses
  with a glint, and drips gather under wipes and written letters and slide down in stops and starts, clearing
  narrow trails. `write(text, options)` writes into the fog like a fingertip, `defog()` demists the pane from the
  bottom up behind a wavy front and `fogUp()` fogs it again (all return promises); `wipeAt()` / `wipePath()` wipe
  from your own events. `cleared` and the `ane-fog-reveal` event (at `threshold`) come from a CPU mirror of the fog,
  with no GPU read-back. Default scene: a procedural city street at night (`color`, `accent`, `seed`), or any
  CORS image via `src` / `alt`. Touch keeps vertical scrolling (`touch-action: pan-y`). Reduced motion: no drips and
  instant transitions; wiping and the slow regrowth stay. Stops rendering once the fog has settled.

### Fixed

- Gallery: the "On the workbench" list no longer shows Glass Tabs, which shipped in 0.17.0.

## [0.22.0] - 2026-12-14

### Added

- `<ane-beam-border>` (Beam Border, UI FX): a comet-tailed beam that circles the rounded border of any card
  or button in Canvas 2D, at constant on-screen speed through the corners (arc-length parameterised
  outline). The pointer (within `attract` px, or anywhere inside) or keyboard focus pulls the lead beam the
  short way round to the nearest border point on a critically damped spring; its tail shortens with its
  speed, so a parked beam gathers into a symmetric pool of light that follows round the corners and lights
  the card beneath it. A click or `burst()` splits it into two comets that race round both sides, meet on
  the far side and flash the whole border once, then re-form and set off clockwise. White-hot core, halo and
  light spill (`glow`), `color`, `accent`, `track`, `radius` (or the host's `border-radius`; `999` for
  pills), `thickness`, `length`, `beams` (1–4), `burst`, `speed`; `position`, `bursting` and
  `ane-beam-burst`. The glow paints outside the element as ink overflow (layout containment), so it never
  adds page overflow. Reduced motion shows a static gradient ring with an instant highlight at the
  pointer or focus and never bursts.

## [0.21.0] - 2026-12-07

### Added

- `<ane-halftone-reveal>` (Halftone Reveal, UI FX): a print-style reveal for generated or loading images in
  WebGL2. The picture starts as a halftone screen; the dots swell, merge into a mosaic of the picture's own
  colours and resolve into the full image, along a diagonal front with an organic, noisy edge. Dot edges
  bleed slightly like ink in paper fibres and a fine paper tooth shows until the picture resolves. Inks:
  `mono`, `duotone`, `color` and `cmyk` (four rotated plates that start out of register and drift into
  register as the reveal lands); `dot`, `line` or `square` screens. Autoplays (`duration`, `delay`,
  `loop`) or follows app progress via `progress`; optional `hover` spotlight (`radius`). `cell`, `angle`,
  `softness`, `background`, `color`, `accent`, `ratio`, `seed`. `value`, `webgl`, `replay()` and
  `ane-halftone-complete`. Without `src` it shows the procedural aerial scene, baked at a size matched to
  the displayed width (512–4096, capped by `MAX_TEXTURE_SIZE`). `role="img"` with `alt`, a hidden
  progressbar; reduced motion shows the full image at once. Falls back to a 2D dot screen without WebGL2
  or for cross-origin images without CORS.

## [0.20.0] - 2026-11-27

### Added

- `<ane-orbit-gallery>` (Orbit Gallery, UI FX): real DOM cards (images, text, links) on a tilted 3D ring
  in CSS 3D. Drag or fling it: it coasts with friction and springs onto the nearest card; a press on a
  side card brings it round (and keeps its link from firing), while the front card's link works. Arrow
  keys / Home / End, focus-follow (tabbing into a card turns the ring), optional autoplay that pauses on
  hover, focus and drag, sideways trackpad scrolling, a front-card pop, depth dimming, edge-on fading and
  an optional floor reflection. Carousel semantics with a live announcement; `ane-orbit-change`,
  `index`, `goTo()`, `next()`, `prev()`; `[data-current]` and `--ane-depth` on each card.
  `card-width`, `radius`, `tilt`, `facing`, `pop`, `dim`, `perspective`, `autoplay`, `wheel`,
  `reflect`, `accent`. Reduced motion jumps instead of spinning and disables autoplay.

## [0.19.0] - 2026-11-26

### Added

- `<ane-topography>` (Topography Lines, UI FX): a living contour map as a background. A drifting,
  domain-warped height field is drawn in WebGL2 as constant-width, anti-aliased contour lines with heavier
  index contours, stepped elevation tints and a soft hillshade; contours that would crowd into moiré fade
  out. The pointer slowly raises a hill under it, clicks and taps send ripples (`ripple(x, y)` from JS),
  and theme changes cross-fade. Themes `paper` (light print), `night`, `blueprint`, `moss`, with
  `background` / `color` / `accent` overrides; `levels`, `line-width`, `index`, `scale`, `relief`,
  `ripples`, `fill`, `shade`, `grain`, `quality`. `speed` scales only the drift (`0` = a still map
  that still responds). Reduced motion freezes the terrain and drops ripples; a CSS fallback shows without WebGL.

## [0.18.0] - 2026-11-25

### Added

- `<ane-hold-button>` (Hold to Confirm, UI FX): press and hold to confirm irreversible actions. A liquid
  fill with a rippling front advances while held (squish, progress-tied glow, a shake that builds after
  60%), drains back on early release and completes with a drawn check mark, a particle burst, an
  optional haptic tap and an auto reset. Mouse, touch and keyboard (hold Space / Enter); events
  `ane-hold-start`, `ane-hold-cancel`, `ane-hold-complete`; `progress`, `confirmed`, `reset()`.
  `duration`, `color`, `accent`, `done-text`, `reset-after`, `haptics`, `disabled`. Reduced motion keeps
  the fill but drops the shake, pop and burst.

## [0.17.0] - 2026-11-24

### Added

- `<ane-glass-tabs>` (Glass Tabs, UI FX): a tab bar whose selected tab sits under a liquid-glass lens.
  The lens refracts and magnifies the tabs beneath it through an SVG displacement filter (the
  glass-lens optics, with chromatic dispersion), slides on a spring, stretches with its speed like a
  drop and can be dragged to scrub between tabs. ARIA tablist with roving tab index, arrow keys,
  Home/End and `ane-tab-change`. `selected`, `accent`, `tint`, `strength`, `curvature`,
  `dispersion`, `stretch`. Reduced motion jumps without sliding or stretching.

## [0.16.0] - 2026-11-23

### Added

- `<ane-dither-gradient>` (Dither Gradient, UI FX): a flowing multi-stop gradient, or any image (`src`),
  rendered by a WebGL2 shader through a limited palette with Bayer 8×8 / 4×4 or noise dithering.
  Palette presets `sunset`, `paper`, `gameboy`, `mono`, `cga`, `ocean` or any colour list (`auto` = the
  gradient stops); `pixel`, `dither`, `spread`, `scale`; a lens under the pointer shows the smooth,
  undithered colours (`lens`, `lens-size`). Slotted content layers on top; CSS gradient fallback without
  WebGL2; adaptive resolution. Reduced motion stops the flow. Its demo scene adds a light, printed theme.

## [0.15.0] - 2026-11-22

### Added

- `<ane-ascii-field>` (ASCII Field, UI FX): a flowing field of ASCII characters rendered by a WebGL2
  fragment shader. Brightness of a domain-warped noise field picks the glyph; a glyph atlas redrawn at
  exactly the cell size keeps characters crisp. The characters gather into a word (`text`, `reveal`,
  `text-y`, `morph()`, `dissolve()`) or an image (`src`), brighten under the pointer and ripple with
  click shock waves (`shockwave()`). Slotted content layers on top. `charset` presets, `cell`, `color`,
  `accent`, `contrast`, `scale`, `interactive`, `quality` (adaptive; software rasterisers start at
  half resolution). Reduced motion freezes the field.

## [0.14.0] - 2026-11-21

### Added

- `<ane-spotlight-grid>` (Spotlight Grid, UI FX): one shared light for a whole wall of cards. It
  follows the pointer on a spring, lights card borders by distance (neighbours too, across the gaps),
  reveals a dot grid behind the cards, adds a surface sheen and sends a light wave through the wall
  on click (`pulse()`). Idle drift, keyboard focus moves the light, touch drag. `color`, `accent`,
  `radius`, `intensity`, `border`, `sheen`, `dots`, `dot-gap`, `idle`. Reduced motion: no inertia,
  drift or waves.

### Changed

- `scripts/capture.mjs`: scenes can declare their own encoder settings (`capture: { gifFps, gifColors,
  gifDither, crf }`; command-line flags still win), so `npm run capture -- <id>` reproduces committed
  media. Running it without an id now prints usage instead of re-capturing every effect; use `--all`.

## [0.13.0] - 2026-11-20

### Added

- `<ane-tilt-holo-card>` (Holographic Tilt Card, UI FX): a card that tilts towards the pointer on
  springs with a procedural holographic foil (`sparkle`, `lines`, `scales` or `none`) that shows
  a rainbow only where the pattern and the pointer's light overlap, a broad iridescent sheen, a
  glare, a shimmering rim and a counter-moving shadow. Any HTML inside; idle sway; optional
  gyroscope (`gyro`); keyboard focus inside tilts it. `tilt`, `foil`, `foil-strength`, `sheen`,
  `glare`, `blend`, `hue`, `radius`, `ratio`, `perspective`, `idle`, `seed`; `tiltAngles`.
  Reduced motion keeps the card flat with a static sheen.

### Changed

- `springStep` moved to `core/math` and is shared by effects (still exported from `magnet-dock`).

## [0.12.0] - 2026-11-19

### Added

- `<ane-magnet-dock>` (Magnetic Dock, UI FX): a dock for any buttons or links. Icons swell under
  the pointer on springs with a slight overshoot (cosine-squared falloff), neighbours lean in, one
  shared label glides between items and resizes to the new text, and launches bounce with squash
  and stretch. A real toolbar: roving tab index, arrow keys / Home / End, focus magnifies like hover;
  touch scrubbing; activity dots from `data-active`; `fit="auto"` shrinks icons on narrow screens.
  `size`, `magnify`, `range`, `lean`, `gap`, `tint`, `accent`, `labels`, `fit`; `launch()`,
  `items`, `ane-dock-launch`. Reduced motion snaps to a fixed scale with no springs or bounce.

## [0.11.0] - 2026-11-18

### Added

- `<ane-decrypt-text>` (Decrypt Text, UI FX): text that decodes itself out of scrambled glyphs
  without layout jitter. Cells keep their final width and scramble only through glyphs of a
  similar width in the element's font; changing `text` morphs from the old string with cells
  opening and closing smoothly; CJK positions scramble through CJK glyphs. `trigger`
  (`view` / `hover` / `manual`), `order`, `charset`, `stagger`, `scramble`, `accent`, `glow`,
  `seed`; `decode()`, `ane-decrypt-done`. Screen readers get the final text; reduced motion fades.

## [0.10.1] - 2026-11-17

### Fixed

- `<ane-image-reveal>`: smoother on slow GPUs and software WebGL. The canvas uses at most 1.5 device
  pixels per CSS pixel and the render scale steps down (to 0.5) while denoising if frames run long
  (`renderScale`). Caught by the CI frame-budget check, which ran at 25–30 frames in 2 s.

## [0.10.0] - 2026-11-17

### Added

- `<ane-aurora>` (Aurora Curtain), the first effect of the new **UI FX** series: a WebGL2
  northern-lights hero background. Curtains with bright hems, rising rays and drifting folds that
  lean towards the pointer (`interactive`), twinkling stars, rim-lit mountain ridges and a
  film-grain overlay. Palettes `borealis`, `dusk`, `glacier`, `ember` or custom `color` /
  `accent`; `intensity`, `rays`, `stars`, `horizon`, `grain`, `quality`, `seed`. Slotted hero
  content stays plain HTML. The render scale adapts downwards on slow GPUs (`renderScale`). CSS
  fallback without WebGL2; reduced motion shows a still frame.

## [0.9.0] - 2026-11-16

### Added

- `<ane-image-reveal>` (Image Reveal FX): image generation shown like a real diffusion
  sampler. A WebGL2 shader mixes a coarse-to-fine prediction with per-step noise
  (x_t = √ᾱ·x̂₀ + √(1−ᾱ)·ε) on latent blocks that dissolve like a VAE decode. Autoplay or
  backend-driven `progress` with a step counter, prompt and seed HUD, `ane-reveal-complete`,
  and an optional `compare` divider (drag or keyboard, `role="slider"`) between the starting
  noise and the result. Works with your `src` or a procedural aerial scene; reduced motion.

### Changed

- `npm run capture` accepts `--gif-colors`, `--gif-dither` and `--crf` for high-entropy
  effects such as noise and grain.
- `scan-reveal`'s procedural scene shader is exported for reuse by other WebGL effects.

## [0.8.0] - 2026-11-15

### Added

- `<ane-glass-lens>` (Liquid Glass Lens): a liquid-glass lens that refracts the live DOM it
  wraps, via an SVG `filter: url()` chain (works in Chromium, Firefox and Safari): an SDF
  displacement map with a magnifying dome and an outward-bending rim, RGB dispersion, alpha
  restore, lens-shape masking and a specular rim. `mode="read"` shows an assistant reading a
  source line by line, dwelling on citations (`marks`) and highlighting them
  (`ane-lens-mark`, `ane-lens-done`, `found`); `follow` tracks the pointer (tap to place on
  touch screens); `static` with `focusOn()`. Reduced motion, polite announcements.

## [0.7.0] - 2026-11-14

### Added

- `<ane-agent-flow>` (Agent Flow Visualizer): a live flow graph of an agent run. Steps
  (`plan`, `think`, `search`, `retrieve`, `code`, `tool`, `answer`) arrive through
  `addStep` / `updateStep` or a diffed `steps` array and grow into a layered DAG with joins;
  running steps glow and their edges carry data, durations are measured automatically, and
  steps expand (native buttons) to show their `output`. A single-column stack layout with
  rails below 560px (`layout`), `theme="light"`, a camera that follows running work and
  zooms out at the end, `ane-step-change` / `ane-step-toggle`, polite announcements and a
  reduced-motion variant.

### Fixed

- Showcase: the Satellite Scan Reveal "Replay autoplay" button now scrolls the preview into view.
  The scan pauses while off-screen, so on phones a replay used to start unseen (and the e2e
  test that covered it was flaky).

## [0.6.0] - 2026-11-11

### Added

- `<ane-scan-reveal>` (Satellite Scan Reveal): a WebGL2 push-broom scan that reveals imagery
  (band-misregistration fringes and detector striping calibrate away behind the sensor line),
  then a dashed inference sweep that overlays a land-cover mask with crisp outlines. Works with
  your `src`/`mask` images (2D fallback for non-CORS images) or a seeded procedural farmland
  scene and mask. Autoplay (`duration`, `loop`, `replay()`) or app-driven `progress` /
  `analysis`, a HUD (`caption`, `detail`, live status, `classes` legend), `phase`,
  `ane-scan-complete`, progressbar semantics, redraw-only-on-change and reduced motion.

### Changed

- Showcase: the "On the workbench" list moves on to the next effects.

## [0.5.0] - 2026-11-10

### Removed

- `<ane-orbit-loader>` (Orbit Data Loader) and its `ai-native-effects/orbit-loader` entry point,
  CDN module, playground, docs and previews. It is superseded by
  `<ane-orbit-loading-screen>`, which covers the same use case with a far richer presentation.
  The old playground URL now redirects to the loading screen. Projects pinned to
  `#v0.2.0`–`#v0.4.0` keep working.

### Changed

- `<ane-orbit-loading-screen>` now declares the typed `ane-complete` event itself.
- Showcase: the "On the workbench" list shows what is actually coming next.

## [0.4.0] - 2026-11-10

### Added

- `<ane-token-stream>` (Token Stream Text): streamed LLM text that writes itself smoothly.
  A safe incremental tokenizer (holds back half-words, unclosed code and ambiguous markers),
  `Intl.Segmenter` word or grapheme reveal (CJK included), adaptive pacing that drains
  bursts with a ~0.8 s time constant, blur-to-sharp "ink" with an accent-to-text color dry,
  a breathing caret with a trailing glow, line breaks, paragraphs, inline code and bold.
  API: `write()`, `done()`, `stream()` (async iterables and `ReadableStream`s of text or
  bytes), `skip()`, `reset()`, `finished`, and the `ane-stream-end` event. `aria-busy`
  while streaming, optional completion announcement and a reduced-motion variant.

## [0.3.0] - 2026-11-09

### Added

- `<ane-orbit-loading-screen>` (Orbit Loading Screen): a full loading screen. A WebGL2 planet
  (baked procedural terrain, clouds, night lights and atmosphere) is revealed tile by tile as
  progress grows: blurred preview → full detail, with satellite swaths, an indeterminate scan,
  a completion flash and a failed state. A DOM panel shows the eyebrow, heading, percentage,
  steps (`steps` / `step`), detail and status lines, plus an `actions` slot. Supports
  `fullscreen`, adaptive `quality`, container-driven layout, a 2D fallback without WebGL,
  progressbar semantics and a reduced-motion variant.
- Showcase: full-bleed playground viewport and a full-screen preview.

## [0.2.0] - 2026-11-09

### Added

- `<ane-orbit-loader>` (Orbit Data Loader): a Canvas 2D progress loader with a procedural
  dotted planet, 1–6 satellites downlinking data packets and a progress ring. Determinate
  (`progress`, fractions or percentages) and indeterminate modes with a cross-fade, a
  completion pulse with the `ane-complete` event, an `error` state, an optional percentage,
  `role="progressbar"` semantics and a reduced-motion variant.
- Playground API: `unset(attr)` removes an attribute and keeps the code snippet in sync.

### Fixed

- Showcase: the preview background buttons were unreadable on the light background and
  did not show which background was selected.

## [0.1.0] - 2026-11-08

### Added

- `<ane-thinking-buddy>` (AI Thinking Buddy): an SVG robot with `idle`, `thinking`,
  `waiting`, `success` and `error` states, state badges, confetti, pointer tracking,
  localisable ARIA labels, optional live announcements and a reduced-motion variant.
- Core runtime: shared `requestAnimationFrame` ticker with per-frame budget stats,
  `EffectElement` base class (off-screen pausing, `speed`, `motion`, `size`), SSR-safe imports.
- Showcase site with gallery and interactive playground (live code snippets for HTML,
  React, Vue and the JS API), deployed to GitHub Pages together with CDN-ready ES modules.
- Deterministic capture pipeline (`npm run capture`): virtual-time recording to GIF, MP4,
  poster and thumbnail.
- Quality gate: unit tests (Vitest) and Playwright e2e checks for runtime errors,
  responsive layout, axe-core WCAG 2.2 AA, frame budget, reduced motion and off-screen pausing.
