/**
 * Quality gate for the showcase site and every effect: runtime errors, responsive
 * layout, accessibility (axe-core), a frame-time budget and reduced-motion support.
 * Runs against the production build (`npm run build`) on a desktop and a mobile profile.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

interface Effect {
  id: string;
  tag: string;
  status: string;
}

const effects = (JSON.parse(readFileSync('effects.json', 'utf8')).effects as Effect[]).filter(
  (effect) => effect.status === 'stable',
);
const pages = ['index.html', ...effects.map((effect) => `effects/${effect.id}.html`)];

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

for (const path of pages) {
  test.describe(path, () => {
    test('loads without errors', async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(path);
      await page.waitForTimeout(1000);
      expect(errors).toEqual([]);
    });

    test('has no horizontal overflow', async ({ page }) => {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test('passes axe WCAG 2.2 AA checks', async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(600);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations
        .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
        .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
      expect(blocking).toEqual([]);
    });
  });
}

for (const effect of effects) {
  test.describe(`<${effect.tag}>`, () => {
    test('stays within the frame budget', async ({ page }) => {
      await page.goto(`effects/${effect.id}.html`);
      await page.waitForTimeout(300);
      await page.evaluate(() => window.__ane!.resetTickerStats());
      await page.waitForTimeout(2000);
      const stats = await page.evaluate(() => window.__ane!.getTickerStats());
      expect(stats.frames, 'animation loop should be running').toBeGreaterThan(30);
      expect(stats.averageWorkMs, 'mean JS time per frame (ms)').toBeLessThan(2);
    });

    test('respects prefers-reduced-motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`effects/${effect.id}.html`);
      const element = page.locator(effect.tag).first();
      await expect(element).toBeVisible();
      expect(await element.evaluate((el) => (el as HTMLElement & { reducedMotion: boolean }).reducedMotion)).toBe(true);
    });

    test('fits a 320px wide screen', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(`effects/${effect.id}.html`);
      const box = await page.locator(effect.tag).first().boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test('pauses while off-screen', async ({ page }) => {
      await page.goto(`effects/${effect.id}.html`);
      await page.waitForTimeout(300);
      const visible = await page.evaluate(() => window.__ane!.getTickerStats().subscribers);
      expect(visible).toBeGreaterThan(0);
      await page.evaluate(() => {
        document.querySelectorAll('main > *').forEach((node) => ((node as HTMLElement).style.marginTop = '0'));
        const spacer = document.createElement('div');
        spacer.style.height = '5000px';
        document.querySelector('main')!.prepend(spacer);
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.__ane!.getTickerStats().subscribers)).toBe(0);
    });
  });
}

test('gallery lists every stable effect', async ({ page }) => {
  await page.goto('index.html');
  await expect(page.locator('#effect-grid .card')).toHaveCount(effects.length);
});

test('thinking buddy playground drives the element and the snippet', async ({ page }) => {
  await page.goto('effects/thinking-buddy.html');
  const buddy = page.locator('#buddy');
  await page.getByRole('button', { name: 'success', exact: true }).click();
  await expect(buddy).toHaveAttribute('state', 'success');
  await expect(page.locator('#code-snippet')).toContainText('state="success"');
  await expect(page.locator('#event-log')).toContainText('thinking → success');

  await page.getByRole('tab', { name: 'React' }).click();
  await expect(page.locator('#code-snippet')).toContainText("import 'ai-native-effects/thinking-buddy'");

  await page.getByLabel('Speed').evaluate((input: HTMLInputElement) => {
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(buddy).toHaveAttribute('speed', '2');
  const label = await buddy.evaluate((el) => el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label'));
  expect(label).toBe('AI assistant finished successfully');
});

test('orbit loading screen playground drives progress, steps and full screen', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/orbit-loading-screen.html');
  const screen = page.locator('#effect');
  const meter = screen.locator('[role="progressbar"]');
  await expect(meter).toHaveAttribute('aria-valuenow', '62');
  await expect(meter).toHaveAttribute('aria-labelledby', 'heading');

  await page.getByLabel('Active step').evaluate((input: HTMLInputElement) => {
    input.value = '3';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(screen).toHaveAttribute('step', '3');
  await expect(screen.locator('.steps li').nth(3)).toHaveAttribute('data-status', 'active');
  await expect(page.locator('#code-snippet')).toContainText('step="3"');

  await page.getByRole('button', { name: 'Indeterminate' }).click();
  await expect(meter).not.toHaveAttribute('aria-valuenow');

  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(screen).toHaveAttribute('fullscreen', '');
  const viewport = page.viewportSize()!;
  const box = (await screen.boundingBox())!;
  expect(Math.round(box.width)).toBe(viewport.width);
  expect(Math.round(box.height)).toBe(viewport.height);
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(screen).not.toHaveAttribute('fullscreen');

  await screen.evaluate((el) => el.setAttribute('progress', '1'));
  await expect(page.locator('#event-log')).toContainText('ane-complete', { timeout: 5000 });
  await expect(meter).toHaveAttribute('aria-valuetext', 'Complete');
  expect(errors).toEqual([]);
});

test('token stream playground streams, skips and resets', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/token-stream.html');
  const stream = page.locator('#effect');
  const body = stream.locator('.body');
  await expect(body).toHaveAttribute('aria-busy', 'true');
  await expect(body).toContainText('Flood extent grew by 38%', { timeout: 5000 });

  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(body).toContainText('export the change map as a GeoTIFF.');
  await expect(body).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#event-log')).toContainText('ane-stream-end');

  await page.getByRole('button', { name: 'char', exact: true }).click();
  await expect(stream).toHaveAttribute('granularity', 'char');
  await page.getByRole('button', { name: '中文回答' }).click();
  await expect(body).toContainText('洪水范围扩大了', { timeout: 8000 });
  await expect(page.locator('#code-snippet')).toContainText('granularity="char"');

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(body).toHaveText('');
  expect(errors).toEqual([]);
});

test('scan reveal playground autoplays, switches to manual control and replays', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/scan-reveal.html');
  const scan = page.locator('#effect');
  await expect(scan).not.toHaveAttribute('progress');
  await expect(scan.locator('.phase')).toHaveText(/Acquiring|Analyzing|Complete/);

  const set = async (label: string, value: string): Promise<void> => {
    await page.getByLabel(label).evaluate((input: HTMLInputElement, v) => {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  };
  await set('Acquisition (drive manually)', '0.5');
  await expect(scan).toHaveAttribute('progress', '0.5');
  await expect(scan.locator('.pct')).toHaveText('50%');
  await set('Ground-track angle (°)', '20');
  await expect(scan).toHaveAttribute('angle', '20');
  await expect(page.locator('#code-snippet')).toContainText('angle="20"');

  await set('Acquisition (drive manually)', '1');
  await expect(page.locator('#event-log')).toContainText('acquisition', { timeout: 5000 });

  await page.getByRole('button', { name: 'Replay autoplay' }).click();
  await expect(scan).not.toHaveAttribute('progress');
  await expect(scan).toBeInViewport();
  await expect(scan.locator('.phase')).toHaveText('Acquiring');
  expect(await scan.evaluate((el) => (el as HTMLElement & { webgl: boolean }).webgl)).toBe(true);
  expect(errors).toEqual([]);
});

test('halftone reveal playground autoplays to completion, switches ink and replays', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/halftone-reveal.html');
  const reveal = page.locator('#effect');
  type Halftone = HTMLElement & { webgl: boolean; value: number };
  await expect(reveal).not.toHaveAttribute('progress');
  expect(await reveal.evaluate((el) => (el as Halftone).webgl)).toBe(true);

  // Default autoplay is 400 ms delay + 2600 ms reveal.
  await expect(page.locator('#event-log')).toContainText('ane-halftone-complete', { timeout: 8000 });
  await expect(page.locator('#event-log')).toContainText('ink mono');

  // CMYK screens default to 0°, and the playground follows that.
  await page.getByRole('button', { name: 'cmyk', exact: true }).click();
  await expect(reveal).toHaveAttribute('ink', 'cmyk');
  await expect(reveal).toHaveAttribute('angle', '0');
  await expect(page.locator('#code-snippet')).toContainText('ink="cmyk"');
  await expect(page.locator('#event-log')).toContainText('ink cmyk', { timeout: 8000 });

  await page.getByRole('button', { name: 'Replay autoplay' }).click();
  await expect.poll(() => reveal.evaluate((el) => (el as Halftone).value)).toBeLessThan(0.5);
  await expect(reveal).toBeInViewport();
  expect(errors).toEqual([]);
});

test('agent flow playground simulates a run, expands steps and adapts its layout', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/agent-flow.html');
  const flow = page.locator('#effect');
  const plan = flow.locator('li.node[data-kind="plan"]');
  await expect(plan).toHaveAttribute('data-status', 'done', { timeout: 5000 });
  await expect(flow.locator('li.node')).toHaveCount(7, { timeout: 12000 });
  await expect(flow.locator('li.node[data-status="done"]')).toHaveCount(7, { timeout: 12000 });

  // Steps are real buttons: keyboard expands them and reveals the output.
  const s1 = flow.locator('li.node[data-kind="retrieve"]');
  const button = s1.locator('button.card');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(s1.locator('.output')).toContainText('S1A_IW_GRDH');
  await expect(page.locator('#event-log')).toContainText('expanded');

  await page.getByRole('button', { name: 'Fail a step' }).click();
  await expect(flow.locator('li.node[data-status="error"]')).toHaveCount(1);

  await page.getByRole('button', { name: 'stack', exact: true }).click();
  await expect(flow).toHaveAttribute('layout', 'stack');
  expect(await flow.evaluate((el) => (el as HTMLElement & { stacked: boolean }).stacked)).toBe(true);
  await page.getByRole('button', { name: 'light', exact: true }).click();
  await expect(page.locator('#code-snippet')).toContainText('theme="light"');
  expect(errors).toEqual([]);
});

test('glass lens playground reads, highlights citations and follows the pointer', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/glass-lens.html');
  const lens = page.locator('#effect');
  await expect(lens).toHaveAttribute('mode', 'read');
  await expect(page.locator('#event-log')).toContainText('#1:', { timeout: 15000 });
  expect(await lens.evaluate((el) => (el as HTMLElement & { found: Element[] }).found.length)).toBeGreaterThan(0);
  // The content stays real, selectable text.
  await expect(lens.locator('mark').first()).toHaveText('The river peaked on 11 June at 15.9 metres');

  await page.getByRole('button', { name: 'follow', exact: true }).click();
  await expect(lens).toHaveAttribute('mode', 'follow');
  const art = page.locator('.glass-art');
  await art.scrollIntoViewIfNeeded();
  const box = (await art.boundingBox())!;
  if (test.info().project.name === 'mobile') await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  else await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await expect
    .poll(() => lens.evaluate((el) => Number(getComputedStyle(el.shadowRoot!.querySelector('.lens')!).opacity)))
    .toBeGreaterThan(0.8);
  expect(await lens.evaluate((el) => (el.shadowRoot!.querySelector('.content') as HTMLElement).style.filter)).toContain('#ane-glass');
  expect(errors).toEqual([]);
});

test('image reveal playground denoises, compares and follows server steps', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/image-reveal.html');
  const reveal = page.locator('#effect');
  await expect(reveal).toHaveAttribute('compare', '');
  await expect(reveal).toHaveAttribute('data-phase', 'done', { timeout: 8000 });
  await expect(page.locator('#event-log')).toContainText('ane-reveal-complete');
  expect(await reveal.evaluate((el) => (el as HTMLElement & { webgl: boolean }).webgl)).toBe(true);

  // The compare divider is a keyboard-operable slider.
  const knob = reveal.locator('[role="slider"]');
  await expect(knob).toHaveAttribute('aria-valuenow', '50', { timeout: 4000 });
  await knob.focus();
  await page.keyboard.press('Home');
  await expect(knob).toHaveAttribute('aria-valuenow', '0');
  await page.keyboard.press('ArrowRight');
  await expect(knob).toHaveAttribute('aria-valuenow', '2');

  // Driven mode: the counter reports the backend's step.
  await page.getByLabel('Progress (drive manually)').evaluate((input: HTMLInputElement) => {
    input.value = '0.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(reveal).toHaveAttribute('progress', '0.5');
  await expect(reveal.locator('[role="progressbar"]')).toHaveAttribute('aria-valuetext', 'Step 15 of 30');
  expect(errors).toEqual([]);
});

test('aurora playground renders with WebGL, switches palettes and keeps content interactive', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/aurora.html');
  const aurora = page.locator('#effect');
  expect(await aurora.evaluate((el) => (el as HTMLElement & { webgl: boolean }).webgl)).toBe(true);
  // The background fills its container.
  const host = (await aurora.boundingBox())!;
  const panel = (await page.locator('#viewport').boundingBox())!;
  expect(host.width).toBeGreaterThan(panel.width - 4);

  await page.getByRole('button', { name: 'ember', exact: true }).click();
  await expect(aurora).toHaveAttribute('palette', 'ember');
  await expect(page.locator('#code-snippet')).toContainText('palette="ember"');

  // Slotted hero content stays real, clickable HTML.
  await expect(aurora.getByRole('link', { name: 'Start for free' })).toBeVisible();
  await aurora.hover();
  expect(errors).toEqual([]);
});

test('decrypt text playground decodes, morphs custom text and stays jitter-free', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/decrypt-text.html');
  const title = page.locator('#effect');
  await expect(title).toHaveAttribute('aria-label', 'Interfaces that');
  // Only the done handler writes the decoded text into the log.
  await expect(page.locator('#event-log')).toContainText('· Interfaces that', { timeout: 6000 });

  // The headline keeps its width while it re-decodes (no layout jitter).
  const before = (await title.boundingBox())!.width;
  // A click would first scroll the button (low in the controls) into view, which can push the
  // headline off screen, and an off-screen decrypt finishes at once. Press it from the keyboard instead.
  await page.getByRole('button', { name: 'Decode again' }).evaluate((b: HTMLElement) => b.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect.poll(() => title.evaluate((el) => (el as HTMLElement & { decoding: boolean }).decoding), { timeout: 3000, intervals: [20] }).toBe(true);
  expect(Math.abs((await title.boundingBox())!.width - before)).toBeLessThan(1.5);

  await page.getByLabel('Your text').fill('Decode anything 你好');
  await page.getByRole('button', { name: 'Morph' }).click();
  await expect(title).toHaveAttribute('aria-label', 'Decode anything 你好');
  await expect(page.locator('#event-log')).toContainText('Decode anything 你好', { timeout: 6000 });

  await page.getByLabel('Charset').selectOption('hex');
  await expect(page.locator('#code-snippet')).toContainText('charset="hex"');
  expect(errors).toEqual([]);
});

test('magnet dock playground magnifies under the pointer, follows the keyboard and launches', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/magnet-dock.html');
  const dock = page.locator('#effect');
  await expect(dock).toHaveAttribute('role', 'toolbar');
  const music = page.getByRole('button', { name: 'Music' });
  const files = page.getByRole('button', { name: 'Files' });
  const rest = (await music.boundingBox())!.width;
  const label = dock.locator('.label');

  // Hover: the icon under the pointer swells, its far neighbour barely moves, the label names it.
  const box = (await music.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => (await music.boundingBox())!.width / rest, { timeout: 3000 }).toBeGreaterThan(1.6);
  expect((await files.boundingBox())!.width / rest).toBeLessThan(1.1);
  await expect(label).toHaveText('Music');
  await expect.poll(() => label.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9);

  // Leaving the dock settles everything back.
  await page.mouse.move(box.x + box.width / 2, box.y - 260);
  await expect.poll(async () => (await music.boundingBox())!.width / rest, { timeout: 3000 }).toBeLessThan(1.02);

  // Keyboard: one tab stop, arrows move focus and the focused icon magnifies.
  await files.focus();
  await page.keyboard.press('ArrowRight');
  const messages = page.getByRole('button', { name: 'Messages' });
  await expect(messages).toBeFocused();
  await expect(messages).toHaveAttribute('tabindex', '0');
  await expect(files).toHaveAttribute('tabindex', '-1');
  await expect.poll(async () => (await messages.boundingBox())!.width / rest, { timeout: 3000 }).toBeGreaterThan(1.6);
  await expect(label).toHaveText('Messages');

  // Launch: the event fires and the playground shows the activity dot.
  await page.keyboard.press('ArrowRight');
  const mail = page.getByRole('button', { name: 'Mail' });
  await expect(mail).toBeFocused();
  await expect(mail).not.toHaveAttribute('data-active');
  await page.keyboard.press('Enter');
  await expect(page.locator('#event-log')).toContainText('Mail opened');
  await expect(mail).toHaveAttribute('data-active', '');

  await page.getByLabel('Magnify').fill('1');
  await expect(page.locator('#code-snippet')).toContainText('magnify="1"');
  expect(errors).toEqual([]);
});

test('magnet dock snaps without springs under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/magnet-dock.html');
  const music = page.getByRole('button', { name: 'Music' });
  const rest = (await music.boundingBox())!.width;
  const box = (await music.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => (await music.boundingBox())!.width / rest, { timeout: 2000 }).toBeCloseTo(1.3, 1);
  const files = page.getByRole('button', { name: 'Files' });
  expect((await files.boundingBox())!.width / rest).toBeCloseTo(1, 2);
});

test('holographic tilt card follows the pointer, settles back to its sway and reacts to the controls', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/tilt-holo-card.html');
  const card = page.locator('#effect');
  const angles = () => card.evaluate((el) => (el as HTMLElement & { tiltAngles: [number, number] }).tiltAngles);
  await card.evaluate((el) => el.setAttribute('idle', 'off'));
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;

  // Pointer near the top-right corner: the top and the right side dip away.
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.1);
  await expect.poll(async () => (await angles())[1], { timeout: 3000 }).toBeGreaterThan(10);
  expect((await angles())[0]).toBeGreaterThan(8);
  // Bottom-left: the opposite.
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.9);
  await expect.poll(async () => (await angles())[1], { timeout: 3000 }).toBeLessThan(-10);
  expect((await angles())[0]).toBeLessThan(-8);
  // The glare follows: --px near the left edge.
  expect(Number(await card.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--px')))).toBeLessThan(25);

  // Leaving with idle off settles to the resting pose.
  await page.mouse.move(box.x - 200, box.y - 100);
  await expect.poll(async () => Math.abs((await angles())[1]), { timeout: 3000 }).toBeLessThan(5);

  // Keyboard: the card face is a link; focusing it tilts the card.
  await page.locator('.hc-link').focus();
  await expect.poll(async () => (await angles())[1], { timeout: 3000 }).toBeGreaterThan(5);

  await page.getByRole('button', { name: 'scales' }).click();
  await expect(card).toHaveAttribute('foil', 'scales');
  await expect(page.locator('#code-snippet')).toContainText('foil="scales"');
  expect(await card.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--_pattern'))).toContain('data:image/png');
  expect(errors).toEqual([]);
});

test('holographic tilt card stays flat under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/tilt-holo-card.html');
  const card = page.locator('#effect');
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.1);
  await page.waitForTimeout(500);
  expect(await card.evaluate((el) => (el as HTMLElement & { tiltAngles: [number, number] }).tiltAngles)).toEqual([0, 0]);
});

test('spotlight grid follows the pointer, lights neighbouring borders and sends a wave', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/spotlight-grid.html');
  const grid = page.locator('#effect');
  await grid.evaluate((el) => el.setAttribute('idle', 'off'));
  await grid.scrollIntoViewIfNeeded();
  const cards = grid.locator('article');
  await expect(cards).toHaveCount(5);
  const b = (await cards.nth(1).boundingBox())!;
  const g = (await grid.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  const v = (p: string) => grid.evaluate((el, prop) => parseFloat((el as HTMLElement).style.getPropertyValue(prop)), p);
  await expect.poll(() => v('--i'), { timeout: 3000 }).toBeGreaterThan(0.9);
  await expect.poll(async () => Math.abs((await v('--x')) - (b.x - g.x + b.width / 2)), { timeout: 3000 }).toBeLessThan(4);

  // Click: a wave runs through the wall and lights rings as it passes.
  await page.mouse.down();
  await page.mouse.up();
  await expect
    .poll(() => grid.evaluate((el) => Math.max(...[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ring')].map((r) => parseFloat(r.style.getPropertyValue('--pulse') || '0')))), { timeout: 2000 })
    .toBeGreaterThan(0.2);

  // Keyboard: focusing a card moves the light to it.
  await page.mouse.move(g.x - 300, g.y - 200);
  await cards.nth(4).focus();
  const c = (await cards.nth(4).boundingBox())!;
  await expect.poll(async () => Math.abs((await v('--x')) - (c.x - g.x + c.width / 2)), { timeout: 3000 }).toBeLessThan(4);

  await page.getByRole('button', { name: 'off', exact: true }).first().click();
  await expect(page.locator('#code-snippet')).toContainText('dots="off"');
  expect(errors).toEqual([]);
});

test('ascii field renders with WebGL, morphs words and reacts to the pointer', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/ascii-field.html');
  const field = page.locator('#effect');
  await field.scrollIntoViewIfNeeded();
  expect(await field.evaluate((el) => (el as HTMLElement & { webgl: boolean }).webgl)).toBe(true);
  expect(await field.evaluate((el) => (el as HTMLElement & { renderScale: number }).renderScale)).toBeGreaterThan(0);
  await expect(field).toHaveAttribute('text', 'HELLO');
  await expect(field.getByText('Characters with somewhere to be.')).toBeVisible();

  await page.getByLabel('Morph to').fill('Glyph');
  await page.getByRole('button', { name: 'Morph' }).click();
  await expect(field).toHaveAttribute('text', 'GLYPH', { timeout: 5000 });
  expect(await field.evaluate((el) => el.shadowRoot!.querySelector('.sr')!.textContent)).toBe('GLYPH');

  const box = (await field.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.up();
  await page.getByLabel('Charset').selectOption('blocks');
  await expect(page.locator('#code-snippet')).toContainText('charset="blocks"');
  expect(errors).toEqual([]);
});

test('dither gradient renders with WebGL, switches palettes, dithers an image and shows a lens', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/dither-gradient.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as HTMLElement & { webgl: boolean }).webgl)).toBe(true);
  await expect(el.getByText('Move the pointer to look through the lens.')).toBeVisible();

  await page.getByLabel('Palette').selectOption('gameboy');
  await expect(el).toHaveAttribute('palette', 'gameboy');
  expect(await el.evaluate((n) => (n as HTMLElement & { palette: number[][] }).palette.length)).toBe(4);
  await page.getByRole('button', { name: 'bayer4', exact: true }).click();
  await expect(page.locator('#code-snippet')).toContainText('dither="bayer4"');

  await page.getByRole('button', { name: 'Dither a photo' }).click();
  await expect(el).toHaveAttribute('src', /^data:image\/png/);
  await page.getByRole('button', { name: 'Back to gradient' }).click();
  await expect(el).not.toHaveAttribute('src');

  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('glass tabs: click, keyboard and drag move the glass lens; the panel follows', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/glass-tabs.html');
  const tabs = page.locator('#effect');
  await tabs.scrollIntoViewIfNeeded();
  await expect(tabs).toHaveAttribute('role', 'tablist');
  await expect(page.locator('#panel h3')).toHaveText('Week');
  const lensX = () =>
    tabs.evaluate((el) => {
      const lens = el.shadowRoot!.querySelector<HTMLElement>('.lens')!.getBoundingClientRect();
      return lens.left + lens.width / 2;
    });
  const tab = (name: string) => tabs.getByRole('tab', { name, exact: true });
  const centre = async (name: string) => {
    const b = (await tab(name).boundingBox())!;
    return b.x + b.width / 2;
  };

  await tab('Month').click();
  await expect(tab('Month')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel h3')).toHaveText('Month');
  await expect(page.locator('#event-log')).toContainText('Month');
  await expect.poll(async () => Math.abs((await lensX()) - (await centre('Month'))), { timeout: 3000 }).toBeLessThan(2);

  // Keyboard: selection follows focus.
  await page.keyboard.press('ArrowRight');
  await expect(tab('Year')).toBeFocused();
  await expect(page.locator('#panel h3')).toHaveText('Year');

  // Drag the lens back to "Day".
  const from = await centre('Year');
  const to = await centre('Day');
  const box = (await tabs.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(from + ((to - from) * k) / 8, y);
  await page.mouse.up();
  await expect(page.locator('#panel h3')).toHaveText('Day');
  await expect.poll(async () => Math.abs((await lensX()) - (await centre('Day'))), { timeout: 3000 }).toBeLessThan(2);

  // The refraction filter is attached to the tab content.
  expect(await tabs.evaluate((el) => (el.shadowRoot!.querySelector<HTMLElement>('.content')!.style.filter || '').startsWith('url('))).toBe(true);
  await page.getByLabel('Liquid stretch').fill('0.3');
  await expect(page.locator('#code-snippet')).toContainText('stretch="0.3"');
  expect(errors).toEqual([]);
});

test('hold button: early release drains back, a full hold confirms (mouse and keyboard)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/hold-button.html');
  const btn = page.locator('#effect');
  await btn.scrollIntoViewIfNeeded();
  await expect(btn).toHaveAttribute('role', 'button');
  await page.getByLabel('Hold time (ms)').fill('800');
  const progress = () => btn.evaluate((el) => (el as HTMLElement & { progress: number }).progress);
  const confirmed = () => btn.evaluate((el) => (el as HTMLElement & { confirmed: boolean }).confirmed);
  // The range control scrolls the page (smoothly on mobile): re-aim at the button before each press.
  const aim = async () => {
    await btn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = (await btn.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };

  // Short press: progress rises, then drains back to zero.
  await aim();
  await page.mouse.down();
  await expect.poll(progress, { timeout: 2000 }).toBeGreaterThan(0.2);
  await page.mouse.up();
  await expect(page.locator('#event-log')).toContainText('ane-hold-cancel');
  await expect.poll(progress, { timeout: 3000 }).toBe(0);
  expect(await confirmed()).toBe(false);

  // Full hold: confirmed.
  await aim();
  await page.mouse.down();
  await expect.poll(confirmed, { timeout: 3000 }).toBe(true);
  await page.mouse.up();
  await expect(page.locator('#event-log')).toContainText('ane-hold-complete');
  await btn.evaluate((el) => (el as HTMLElement & { reset(): void }).reset());

  // Keyboard: hold Space on the second button.
  const pub = page.locator('#publish');
  await pub.focus();
  await page.keyboard.down('Space');
  await expect.poll(() => pub.evaluate((el) => (el as HTMLElement & { confirmed: boolean }).confirmed), { timeout: 3000 }).toBe(true);
  await page.keyboard.up('Space');
  expect(errors).toEqual([]);
});

test('topography renders with WebGL, follows the pointer, ripples on click and switches themes', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/topography.html');
  const el = page.locator('#effect');
  type Topo = HTMLElement & { webgl: boolean; hill: number; rippleCount: number; colors: { background: number[] } };
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(await el.evaluate((n) => (n as Topo).webgl)).toBe(true);
  await expect(el.getByText('Move the pointer to raise a hill; click to send a ripple.')).toBeVisible();

  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4);
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.42);
  await expect.poll(() => el.evaluate((n) => (n as Topo).hill), { timeout: 5000 }).toBeGreaterThan(0.5);
  await page.mouse.down();
  await page.mouse.up();
  expect(await el.evaluate((n) => (n as Topo).rippleCount)).toBeGreaterThan(0);

  await page.getByLabel('Theme').selectOption('night');
  await expect(el).toHaveAttribute('theme', 'night');
  await expect(el).not.toHaveAttribute('background'); // the colour pickers follow the theme instead of overriding it
  expect(await el.evaluate((n) => (n as Topo).colors.background[0])).toBeLessThan(0.2);
  await page.getByLabel('Contour density').fill('24');
  await expect(page.locator('#code-snippet')).toContainText('levels="24"');
  await expect(page.locator('#code-snippet')).toContainText('theme="night"');
  expect(errors).toEqual([]);
});

test('orbit gallery: drag snaps to a card, side cards come round, keys and buttons turn the ring', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/orbit-gallery.html');
  const ring = page.locator('#effect');
  type Orbit = HTMLElement & { index: number; moving: boolean; position: number };
  const state = () => ring.evaluate((n) => ({ index: (n as Orbit).index, moving: (n as Orbit).moving, position: (n as Orbit).position }));
  const settled = async () => expect.poll(async () => (await state()).moving, { timeout: 5000 }).toBe(false);
  await ring.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await expect(ring).toHaveAttribute('aria-roledescription', 'carousel');
  expect((await state()).index).toBe(0);

  // Drag left by about two cards: it settles on a whole card further on.
  let box = (await ring.boundingBox())!;
  const y = box.y + box.height * 0.42;
  await page.mouse.move(box.x + box.width * 0.7, y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(box.x + box.width * (0.7 - k * 0.04), y);
  await page.mouse.up();
  await settled();
  const afterDrag = await state();
  expect(afterDrag.index).toBeGreaterThan(0);
  expect(Number.isInteger(afterDrag.position)).toBe(true);
  await expect(page.locator('#now')).toContainText(['Night Swim', 'Static Bloom', 'Paper Moons', 'Glasshouse', 'Low Tide', 'Neon Orchard'][afterDrag.index] ?? '');

  // Click the card to the right of the front one: it comes round and its link does not fire.
  const nextCard = ring.locator('a').nth((afterDrag.index + 1) % 10);
  await nextCard.scrollIntoViewIfNeeded();
  box = (await nextCard.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await settled();
  expect((await state()).index).toBe((afterDrag.index + 1) % 10);
  await expect(page.locator('#event-log')).not.toContainText('Opened');

  // Keyboard and the prev / next buttons.
  await ring.focus();
  await page.keyboard.press('Home');
  await settled();
  expect((await state()).index).toBe(0);
  await page.keyboard.press('ArrowLeft');
  await settled();
  expect((await state()).index).toBe(9);
  await page.getByRole('button', { name: 'Next album' }).click();
  await settled();
  expect((await state()).index).toBe(0);
  await expect(page.locator('#now')).toContainText('Night Swim');
  expect(errors).toEqual([]);
});

test('beam border cruises at its documented speed, follows the pointer and focus, and bursts on click', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/beam-border.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  type Beam = HTMLElement & { position: number; bursting: boolean };
  const position = () => el.evaluate((n) => (n as Beam).position);
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  await page.mouse.move(2, 2);

  // One lap every 4 s at speed 1 (0.25 of the perimeter per second); speed 2 doubles it.
  const lapsPerSecond = () =>
    el.evaluate(async (n) => {
      const beam = n as Beam;
      const p0 = beam.position;
      const t0 = performance.now();
      await new Promise((resolve) => setTimeout(resolve, 800));
      return ((((beam.position - p0) % 1) + 1) % 1) / ((performance.now() - t0) / 1000);
    });
  const cruise = await lapsPerSecond();
  expect(cruise).toBeGreaterThan(0.18);
  expect(cruise).toBeLessThan(0.32);
  await el.evaluate((n) => n.setAttribute('speed', '2'));
  const fast = await lapsPerSecond();
  expect(fast).toBeGreaterThan(0.38);
  expect(fast).toBeLessThan(0.62);
  await el.evaluate((n) => n.setAttribute('speed', '1'));

  // Arc-length fractions on the default outline (radius 16, thickness 2: inset 1 px).
  const box = (await el.boundingBox())!;
  const r = 15;
  const W = box.width - 2;
  const H = box.height - 2;
  const arc = (Math.PI / 2) * r;
  const L = 2 * (W - 2 * r) + 2 * (H - 2 * r) + 4 * arc;
  const rightMiddle = (W - 2 * r + arc + (H - 2 * r) / 2) / L;
  const bottomMiddle = (W - 2 * r + arc + (H - 2 * r) + arc + (W - 2 * r) / 2) / L;
  const topMiddle = (W / 2 - r) / L;

  // The pointer just outside the right edge pulls the beam to the nearest point there.
  await page.mouse.move(box.x + box.width + 30, box.y + box.height / 2);
  await expect.poll(async () => near(await position(), rightMiddle), { timeout: 4000 }).toBeLessThan(0.02);

  // Click near the bottom: two beams race round and meet on the top edge, where one beam re-forms.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6);
  await page.mouse.move(2, 2);
  expect(await el.evaluate((n) => (n as Beam).bursting)).toBe(true);
  await expect(page.locator('#event-log')).toContainText('ane-beam-burst #1');
  // Read the position on the first frame after the burst: polling from out here lets the beam cruise on first.
  const reformed = await el.evaluate(async (n) => {
    const beam = n as Beam;
    const deadline = performance.now() + 4000;
    while (beam.bursting && performance.now() < deadline) await new Promise((resolve) => requestAnimationFrame(resolve));
    return { bursting: beam.bursting, position: beam.position };
  });
  expect(reformed.bursting).toBe(false);
  expect(near(reformed.position, topMiddle)).toBeLessThan(0.03);

  // Keyboard focus pulls the beam to the focused control (the button sits at the bottom).
  await el.locator('.bb-cta').focus();
  await expect.poll(async () => near(await position(), bottomMiddle), { timeout: 4000 }).toBeLessThan(0.04);

  await page.getByLabel('Burst').selectOption('off');
  await expect(page.locator('#code-snippet')).toContainText('burst="off"');
  expect(errors).toEqual([]);
});

test('beam border draws a static ring and never bursts under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/beam-border.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 8);
  expect(await el.evaluate((n) => (n as HTMLElement & { bursting: boolean }).bursting)).toBe(false);
  await expect(page.locator('#event-log')).not.toContainText('ane-beam-burst #');
  // The canvas still shows the ring: some pixels on the border are lit.
  const lit = await el.evaluate((n) => {
    const canvas = n.shadowRoot!.querySelector('canvas')!;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 128) count++;
    return count;
  });
  expect(lit).toBeGreaterThan(500);
});

test('beam border glow never adds page overflow, even against the viewport edge', async ({ page }) => {
  await page.goto('effects/beam-border.html');
  const overflow = await page.evaluate(async () => {
    const el = document.createElement('ane-beam-border');
    el.setAttribute('glow', '1');
    el.setAttribute('thickness', '6');
    el.style.cssText = 'position:absolute;top:0;right:0;width:160px;height:90px;display:block';
    document.body.append(el);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      // The canvas itself still reaches outside the element: the glow is painted, not clipped.
      reach: -parseFloat(canvas.style.left),
    };
  });
  expect(overflow.reach).toBeGreaterThan(40);
  expect(overflow.page).toBeLessThanOrEqual(0);
});

type FogGlass = HTMLElement & {
  webgl: boolean;
  cleared: number;
  dripCount: number;
  write(text: string, options?: { duration?: number }): Promise<void>;
  defog(ms?: number): Promise<void>;
  fogUp(ms?: number): Promise<void>;
};

test('fog glass wipes under the pointer, drips, fogs back, writes, demists with an event and fogs up', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/fog-glass.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as FogGlass).webgl)).toBe(true);
  // The playground greets with a written word; wait for it, then start from a fully fogged pane.
  await expect.poll(() => el.evaluate((n) => (n as FogGlass).cleared), { timeout: 5000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1600);
  await el.evaluate((n) => (n as FogGlass).fogUp(10));
  expect(await el.evaluate((n) => (n as FogGlass).cleared)).toBeLessThan(0.01);

  // Hover-wipe a band across the lower half.
  const box = (await el.boundingBox())!;
  for (let i = 0; i <= 14; i++) await page.mouse.move(box.x + box.width * (0.1 + i * 0.055), box.y + box.height * 0.72);
  await expect.poll(() => el.evaluate((n) => (n as FogGlass).cleared)).toBeGreaterThan(0.04);
  await expect.poll(() => el.evaluate((n) => (n as FogGlass).dripCount), { timeout: 5000 }).toBeGreaterThan(0);

  // The fog condenses back by itself.
  await page.mouse.move(0, 0);
  await el.evaluate((n) => n.setAttribute('regrow', '0.5'));
  await expect.poll(() => el.evaluate((n) => (n as FogGlass).cleared), { timeout: 5000 }).toBeLessThan(0.01);
  await el.evaluate((n) => n.setAttribute('regrow', '7'));

  // write() clears the letters while it writes.
  const written = await el.evaluate(async (n) => {
    await (n as FogGlass).write('hi', { duration: 300 });
    return (n as FogGlass).cleared;
  });
  expect(written).toBeGreaterThan(0.004);

  // Demisting clears the pane and fires the reveal event once.
  const fired = el.evaluate((n) => new Promise<number>((resolve) => n.addEventListener('ane-fog-reveal', (e) => resolve((e as CustomEvent<{ cleared: number }>).detail.cleared), { once: true })));
  await el.evaluate((n) => (n as FogGlass).defog(400));
  expect(await fired).toBeGreaterThanOrEqual(0.5);
  expect(await el.evaluate((n) => (n as FogGlass).cleared)).toBeGreaterThan(0.95);
  await expect(page.locator('#event-log')).toContainText('ane-fog-reveal');
  await el.evaluate((n) => (n as FogGlass).fogUp(300));
  expect(await el.evaluate((n) => (n as FogGlass).cleared)).toBeLessThan(0.01);
  expect(await el.evaluate((n) => (n as FogGlass).dripCount)).toBe(0);

  await page.getByLabel('Brush').fill('60');
  await expect(page.locator('#code-snippet')).toContainText('brush="60"');
  await page.getByRole('button', { name: 'drag' }).click();
  await expect(el).toHaveAttribute('wipe', 'drag');
  expect(errors).toEqual([]);
});

test('fog glass still wipes under reduced motion, but never drips and transitions instantly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/fog-glass.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await el.evaluate((n) => (n as FogGlass).fogUp());
  const box = (await el.boundingBox())!;
  for (let i = 0; i <= 14; i++) await page.mouse.move(box.x + box.width * (0.1 + i * 0.055), box.y + box.height * 0.72);
  await expect.poll(() => el.evaluate((n) => (n as FogGlass).cleared)).toBeGreaterThan(0.04);
  await page.waitForTimeout(2500);
  expect(await el.evaluate((n) => (n as FogGlass).dripCount)).toBe(0);
  const t0 = Date.now();
  await el.evaluate((n) => (n as FogGlass).defog(5000));
  expect(Date.now() - t0).toBeLessThan(1500);
  expect(await el.evaluate((n) => (n as FogGlass).cleared)).toBeGreaterThan(0.95);
});

type Stack = HTMLElement & {
  progress: number;
  exploded: boolean;
  moving: boolean;
  inspected: number;
  layers: HTMLElement[];
  explode(): Promise<void>;
  collapse(): Promise<void>;
  inspect(index?: number): void;
};

test('exploded stack comes apart on hover, inspects from its callouts and locks back pixel for pixel', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/exploded-stack.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const state = () => el.evaluate((n) => ({ progress: (n as Stack).progress, moving: (n as Stack).moving, inspected: (n as Stack).inspected, exploded: (n as Stack).exploded }));
  const transforms = () => el.evaluate((n) => (n as Stack).layers.map((layer) => layer.style.transform));
  await expect(el).toHaveAttribute('aria-roledescription', 'exploded view');
  const flat = await transforms();
  expect(flat).toHaveLength(4);
  expect(flat.every((t) => !t.includes('matrix3d'))).toBe(true);

  // Hover: the stack turns, the layers lift apart and the callouts appear.
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect.poll(async () => (await state()).progress, { timeout: 5000 }).toBe(1);
  await expect(page.locator('#event-log')).toContainText('exploded');
  expect((await transforms()).every((t) => t.startsWith('matrix3d('))).toBe(true);
  const data = page.getByRole('button', { name: /^02 Data/ });
  await expect(data).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Higher layers sit higher on screen, evenly spaced.
  const anchors = await el.evaluate((n) =>
    (n as Stack).layers.map((layer) => {
      const r = layer.getBoundingClientRect();
      return r.top + r.height / 2;
    }),
  );
  for (let i = 1; i < anchors.length; i++) expect(anchors[i]!).toBeLessThan(anchors[i - 1]!);

  // Hover a callout: its layer is inspected and the rest dim.
  await data.hover();
  await expect.poll(async () => (await state()).inspected).toBe(1);
  await expect(page.locator('#event-log')).toContainText('layer 2: Data');
  await expect.poll(() => el.evaluate((n) => Number((n as Stack).layers[3]!.style.opacity || 1))).toBeLessThan(0.6);

  // Leave: everything returns to exactly where it was.
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await state()).progress, { timeout: 5000 }).toBe(0);
  await expect.poll(async () => (await state()).moving).toBe(false);
  expect(await transforms()).toEqual(flat);
  expect(await el.evaluate((n) => (n as Stack).layers.map((layer) => layer.style.opacity))).toEqual(['', '', '', '']);
  await expect(data).toBeHidden();

  // Keyboard: focusing the stack explodes it, Tab reaches the callouts, leaving collapses it.
  await el.focus();
  await expect.poll(async () => (await state()).exploded).toBe(true);
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await state()).inspected).toBe(0);
  await page.locator('#toggle').focus();
  await expect.poll(async () => (await state()).progress, { timeout: 5000 }).toBe(0);

  // Manual trigger: the Explode button and the snippet.
  await page.getByRole('button', { name: 'manual', exact: true }).click();
  await expect(el).toHaveAttribute('trigger', 'manual');
  expect(await el.getAttribute('tabindex')).toBeNull();
  await page.locator('#toggle').click();
  await expect(page.locator('#toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await state()).progress, { timeout: 5000 }).toBe(1);
  await page.locator('#inspect').click();
  await expect.poll(async () => (await state()).inspected).toBe(1);
  await expect(page.locator('#code-snippet')).toContainText('trigger="manual"');
  expect(errors).toEqual([]);
});

test('exploded stack scrubs with the scroll position in scroll mode', async ({ page }) => {
  await page.goto('effects/exploded-stack.html');
  const el = page.locator('#effect');
  await page.getByRole('button', { name: 'scroll', exact: true }).click();
  await el.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '1600px';
    document.querySelector('main')!.prepend(spacer);
    const after = document.createElement('div');
    after.style.height = '1600px';
    document.querySelector('main')!.append(after);
  });
  // Centre just above the bottom edge: still flat.
  await el.evaluate((n) => {
    const r = n.getBoundingClientRect();
    window.scrollBy({ top: r.top + r.height / 2 - innerHeight * 0.97, behavior: 'instant' });
  });
  await expect.poll(() => el.evaluate((n) => (n as Stack).progress), { timeout: 5000 }).toBeLessThan(0.02);
  // Centred in the viewport: fully apart.
  await el.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => el.evaluate((n) => (n as Stack).progress), { timeout: 5000 }).toBeGreaterThan(0.98);
});

test('exploded stack switches instantly and keeps still under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/exploded-stack.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'manual', exact: true }).click();
  await page.locator('#toggle').click();
  expect(await el.evaluate((n) => (n as Stack).progress)).toBe(1);
  // No float, no parallax: the layers hold still.
  const before = await el.evaluate((n) => (n as Stack).layers.map((layer) => layer.style.transform));
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2);
  await page.waitForTimeout(600);
  expect(await el.evaluate((n) => (n as Stack).layers.map((layer) => layer.style.transform))).toEqual(before);
  await el.evaluate((n) => (n as Stack).inspect(2));
  expect(await el.evaluate((n) => Number((n as Stack).layers[0]!.style.opacity))).toBeLessThan(0.6);
  await page.locator('#toggle').click();
  expect(await el.evaluate((n) => (n as Stack).progress)).toBe(0);
});

type Caustics = HTMLElement & {
  webgl: boolean;
  rippling: boolean;
  frames: number;
  reducedMotion: boolean;
  drop(x: number, y: number, strength?: number): void;
};

test('caustics animates the swell, makes wakes and splashes that settle, then idles until disturbed', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/caustics.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as Caustics).webgl)).toBe(true);
  const frames = () => el.evaluate((n) => (n as Caustics).frames);
  const rippling = () => el.evaluate((n) => (n as Caustics).rippling);

  // The swell keeps rendering on its own.
  const f0 = await frames();
  await expect.poll(frames).toBeGreaterThan(f0 + 5);
  expect(await rippling()).toBe(false);

  // Frozen swell (speed 0) and no ripples: the renderer stops drawing.
  await page.getByLabel('Speed').fill('0');
  await expect(el).toHaveAttribute('speed', '0');
  // The slider sits low in the controls: bring the pool back before pointing at it.
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const idle = await frames();
  await page.waitForTimeout(400);
  expect(await frames()).toBe(idle);

  // A hover leaves a wake; the water moves again, then settles and idles once more.
  const box = (await el.boundingBox())!;
  for (let i = 0; i <= 12; i++) await page.mouse.move(box.x + box.width * (0.15 + i * 0.05), box.y + box.height * 0.4);
  await expect.poll(rippling).toBe(true);
  await expect.poll(frames).toBeGreaterThan(idle + 3);
  await page.mouse.move(0, 0);
  await expect.poll(rippling, { timeout: 15_000 }).toBe(false);
  await page.waitForTimeout(300);
  const settled = await frames();
  await page.waitForTimeout(400);
  expect(await frames()).toBe(settled);

  // A click splashes; so does the API and the Splash button.
  await el.scrollIntoViewIfNeeded();
  const here = (await el.boundingBox())!;
  await page.mouse.click(here.x + here.width * 0.5, here.y + here.height * 0.3);
  await expect.poll(rippling).toBe(true);
  await expect.poll(rippling, { timeout: 15_000 }).toBe(false);
  await el.evaluate((n) => (n as Caustics).drop(120, 90, 1.5));
  expect(await rippling()).toBe(true);
  await page.locator('#splash').click();
  await expect(page.locator('#state')).toHaveText('rippling');

  // Controls write attributes and the snippet; "none" lettering removes the attribute.
  await page.getByLabel('Depth (px)').fill('820');
  await expect(page.locator('#code-snippet')).toContainText('depth="820"');
  await page.getByLabel('Floor lettering').selectOption('LIDO');
  await expect(el).toHaveAttribute('mark', 'LIDO');
  await page.getByLabel('Floor lettering').selectOption('none');
  await expect(el).not.toHaveAttribute('mark');
  await page.locator('#shower').click();
  await expect(el).toHaveAttribute('rain', '12');
  await expect(page.locator('#shower')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#shower').click();
  await expect(el).toHaveAttribute('rain', '0');
  await page.getByRole('button', { name: 'open', exact: true }).click();
  await expect(el).toHaveAttribute('edges', 'open');
  expect(errors).toEqual([]);
});

test('caustics holds still under reduced motion: no swell, no ripples', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/caustics.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as Caustics).webgl)).toBe(true);
  // Attribute changes redraw once; rain itself must not move anything.
  await el.evaluate((n) => n.setAttribute('rain', '20'));
  await page.waitForTimeout(400);
  const before = await el.evaluate((n) => (n as Caustics).frames);
  expect(before).toBeGreaterThan(0); // drawn
  const box = (await el.boundingBox())!;
  for (let i = 0; i <= 12; i++) await page.mouse.move(box.x + box.width * (0.15 + i * 0.05), box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
  await el.evaluate((n) => (n as Caustics).drop(120, 90, 2));
  await page.waitForTimeout(600);
  expect(await el.evaluate((n) => (n as Caustics).rippling)).toBe(false);
  expect(await el.evaluate((n) => (n as Caustics).frames)).toBe(before);
});

type Knit = HTMLElement & {
  webgl: boolean;
  frames: number;
  knitted: number;
  knitting: boolean;
  phase: 'idle' | 'knitting' | 'unravelling';
  reducedMotion: boolean;
  chart: { cols: number; rows: number; text: { lines: string[] } | null } | null;
  knit(text?: string): Promise<void>;
  unravel(): Promise<void>;
};

/** Installs a listener for ane-knit-done before the page loads; read it back with knitDone(page). */
async function watchKnitDone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __knitDone: string[] };
    w.__knitDone = [];
    document.addEventListener('ane-knit-done', (e) => w.__knitDone.push((e as CustomEvent<{ text: string }>).detail.text));
  });
}
const knitDone = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __knitDone: string[] }).__knitDone);

test('knit knits itself in view, idles, and the wool gives under the pointer and springs back', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await watchKnitDone(page);
  await page.goto('effects/knit.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as Knit).webgl)).toBe(true);
  const frames = () => el.evaluate((n) => (n as Knit).frames);
  // Frames drawn in 300 ms: zero once nothing moves.
  const drawing = async (): Promise<number> => {
    const a = await frames();
    await page.waitForTimeout(300);
    return (await frames()) - a;
  };

  // It knits itself once in view, fires the event, then stops drawing.
  await expect.poll(() => el.evaluate((n) => (n as Knit).knitted), { timeout: 15_000 }).toBe(1);
  await expect.poll(() => el.evaluate((n) => (n as Knit).phase)).toBe('idle');
  await expect.poll(() => knitDone(page)).toEqual(['HELLO']);
  await expect(page.locator('#state')).toHaveText('100% knitted');
  await expect.poll(drawing).toBe(0);
  const idle = await frames();

  // Hovering dents the wool; pressing and dragging pulls it; let go and it springs back, then idles.
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5, { steps: 4 });
  await expect.poll(frames).toBeGreaterThan(idle + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect.poll(drawing, { timeout: 10_000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('knit unravels to the first changed row and knits back; buttons and controls drive it', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await watchKnitDone(page);
  await page.goto('effects/knit.html');
  const el = page.locator('#effect');
  // A quicker needle keeps the test short (the rate follows the attribute at once).
  await el.evaluate((n) => n.setAttribute('duration', '1200'));
  await el.scrollIntoViewIfNeeded();
  const knitted = () => el.evaluate((n) => (n as Knit).knitted);
  await expect.poll(knitted, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => el.evaluate((n) => (n as Knit).phase)).toBe('idle');

  // Same width as HELLO, so the gauge stays and only the rows from the text up are redone. Sample the
  // lowest knitted fraction every frame inside the page, so nothing can scroll the panel away meanwhile.
  await el.scrollIntoViewIfNeeded();
  const [low, phases] = await el.evaluate(async (n) => {
    const k = n as Knit;
    let low = 1;
    const phases = new Set<string>();
    let running = true;
    const sample = (): void => {
      low = Math.min(low, k.knitted);
      phases.add(k.phase);
      if (running) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    await k.knit('MERRY');
    running = false;
    return [low, [...phases].sort()] as const;
  });
  expect(phases).toContain('unravelling');
  expect(phases).toContain('knitting');
  expect(low).toBeLessThan(0.9);
  expect(low).toBeGreaterThan(0.2); // the lower yoke stays on the needles
  expect(await knitted()).toBe(1);
  expect(await el.evaluate((n) => (n as Knit).chart!.text!.lines)).toEqual(['MERRY']);
  await expect.poll(() => knitDone(page)).toEqual(['HELLO', 'MERRY']);

  // The form knits the typed text (upper-cased) and puts it in the snippet.
  await page.locator('#text-input').fill('holly');
  await page.getByRole('button', { name: 'Knit it' }).click();
  await expect(el).toHaveAttribute('text', 'HOLLY');
  await expect(page.locator('#code-snippet')).toContainText('text="HOLLY"');
  await expect.poll(knitted, { timeout: 15_000 }).toBe(1);
  await expect.poll(() => knitDone(page)).toEqual(['HELLO', 'MERRY', 'HOLLY']);

  // Unravel everything, then knit again from the buttons.
  await page.locator('#unravel').click();
  await expect.poll(knitted, { timeout: 15_000 }).toBe(0);
  await page.locator('#reknit').click();
  await expect.poll(knitted, { timeout: 15_000 }).toBe(1);

  // Controls write attributes and the snippet; a palette sets all three yarns.
  await page.getByRole('button', { name: 'snow', exact: true }).click();
  await expect(el).toHaveAttribute('motif', 'snow');
  await page.getByLabel('Stitch (px)').fill('24');
  await expect(page.locator('#code-snippet')).toContainText('stitch="24"');
  await page.getByRole('button', { name: 'Nordic' }).click();
  await expect(el).toHaveAttribute('color', '#1f2f4d');
  await expect(el).toHaveAttribute('accent', '#b8442f');
  await expect(page.getByRole('button', { name: 'Nordic' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('knit shows the finished fabric at once under reduced motion and never dents', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/knit.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as Knit).webgl)).toBe(true);
  await expect.poll(() => el.evaluate((n) => (n as Knit).knitted)).toBe(1);
  expect(await el.evaluate((n) => (n as Knit).knitting)).toBe(false);
  await page.waitForTimeout(300);
  const before = await el.evaluate((n) => (n as Knit).frames);
  expect(before).toBeGreaterThan(0);
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await el.evaluate((n) => (n as Knit).frames)).toBe(before);
  // A new text appears in one step: the promise resolves straight away.
  const took = await el.evaluate(async (n) => {
    const t0 = performance.now();
    await (n as Knit).knit('JOY');
    return performance.now() - t0;
  });
  expect(took).toBeLessThan(100);
  expect(await el.evaluate((n) => [(n as Knit).knitted, (n as Knit).chart!.text!.lines])).toEqual([1, ['JOY']]);
});

type WaxSeal = HTMLElement & {
  webgl: boolean;
  state: 'molten' | 'stamped' | 'broken';
  stamped: number;
  cracked: number;
  frames: number;
  stamp(): void;
  break(): void;
  reset(): void;
};

test('wax-seal renders in WebGL, reacts to pointer & click, and updates via controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('effects/wax-seal.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as WaxSeal).webgl)).toBe(true);
  await expect.poll(() => el.evaluate((n) => (n as WaxSeal).stamped)).toBe(1);
  await expect.poll(() => el.evaluate((n) => (n as WaxSeal).cracked)).toBe(0);

  // Click breaks the seal.
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.up();
  await expect(el).toHaveAttribute('state', 'broken');
  await expect.poll(() => el.evaluate((n) => (n as WaxSeal).cracked), { timeout: 10_000 }).toBe(1);

  // Playground buttons pour molten and stamp die.
  await page.locator('#ws-pour').click();
  await expect(el).toHaveAttribute('state', 'molten');
  await expect.poll(() => el.evaluate((n) => (n as WaxSeal).stamped), { timeout: 10_000 }).toBe(0);
  await page.locator('#ws-stamp').click();
  await expect(el).toHaveAttribute('state', 'stamped');
  await expect.poll(() => el.evaluate((n) => (n as WaxSeal).stamped), { timeout: 10_000 }).toBe(1);

  // Monogram input and palette preset update attributes.
  await page.locator('#ws-mono').fill('ab');
  await page.locator('#ws-apply').click();
  await expect(el).toHaveAttribute('monogram', 'ab');
  await page.getByRole('button', { name: 'Forest' }).click();
  await expect(el).toHaveAttribute('color', '#1f4d3a');
  expect(errors).toEqual([]);
});

test('wax-seal snaps states under reduced motion and ignores pointer movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/wax-seal.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  expect(await el.evaluate((n) => (n as WaxSeal).webgl)).toBe(true);
  await page.waitForTimeout(250);
  const before = await el.evaluate((n) => (n as WaxSeal).frames);
  expect(before).toBeGreaterThan(0);
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7);
  await page.waitForTimeout(250);
  expect(await el.evaluate((n) => (n as WaxSeal).frames)).toBe(before);
  await el.evaluate((n) => (n as WaxSeal).break());
  expect(await el.evaluate((n) => (n as WaxSeal).cracked)).toBe(1);
});

test('wax-seal is a keyboard-operable button while interactive', async ({ page }) => {
  await page.goto('effects/wax-seal.html');
  const el = page.locator('#effect');
  await expect(el).toHaveAttribute('role', 'button');
  await expect(el).toHaveAttribute('tabindex', '0');
  await expect(el).toHaveAttribute('aria-label', 'Wax seal V, sealed');
  await el.focus();
  await page.keyboard.press('Enter');
  await expect(el).toHaveAttribute('state', 'broken');
  await expect(el).toHaveAttribute('aria-label', 'Wax seal V, broken open');
  await expect(page.locator('#ws-status')).toHaveText('state: broken');
  await page.keyboard.press(' ');
  await expect(el).toHaveAttribute('state', 'stamped');
});

type Shelf = HTMLElement & {
  state: string;
  openIndex: number;
  progress: number;
  leans: number[];
  open(index: number): void;
  close(): void;
};
const shelfState = (n: Element) => {
  const s = n as Shelf;
  return { state: s.state, open: s.openIndex, leans: s.leans, focus: s.shadowRoot!.activeElement?.className ?? '' };
};

test('bookshelf: a click takes a book down, the neighbour leans, the page works, and it goes back', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/bookshelf.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect((await el.evaluate(shelfState)).state).toBe('closed');

  // A real click on the fifth spine. Re-aim after scrolling (mobile controls can scroll the page).
  const spine = el.locator('.spine').nth(4);
  await spine.scrollIntoViewIfNeeded();
  const box = (await spine.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.45);
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('open');
  const open = await el.evaluate(shelfState);
  expect(open.open).toBe(4);
  // The next book tipped left into the gap and rests there; nothing else moved.
  expect(open.leans[5]).toBeLessThan(-0.05);
  expect(open.leans.filter((l, i) => i !== 5).every((l) => l === 0)).toBe(true);
  await expect(spine).toHaveAttribute('aria-expanded', 'true');

  // The page is ordinary, usable HTML. (A real pointer click: Playwright's actionability probe retargets
  // hits on slotted content inside 3D layers to the shadow host.)
  const add = page.locator('article.pick').nth(4).getByRole('button', { name: 'Add to bag' });
  await expect(add).toBeVisible();
  await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  // Wider CI fonts can push the button below the page fold: scroll the page (a scroller) to it.
  await add.evaluate((n) => n.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  await page.waitForTimeout(200);
  const addBox = (await add.boundingBox())!;
  await page.mouse.click(addBox.x + addBox.width / 2, addBox.y + addBox.height / 2);
  await expect(page.locator('article.pick').nth(4).locator('button')).toHaveAttribute('aria-pressed', 'true');
  expect((await el.evaluate(shelfState)).state).toBe('open');

  // Escape puts it back and returns focus to its spine; the neighbour stands up again.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('closed');
  const closed = await el.evaluate(shelfState);
  expect(closed.leans.every((l) => l === 0)).toBe(true);
  expect(closed.focus).toContain('spine');
  await expect(spine).toHaveAttribute('aria-expanded', 'false');

  // Keyboard: arrows move along the shelf (roving focus), Enter opens, the close button closes.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(await el.locator('.spine').nth(6).getAttribute('tabindex')).toBe('0');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await el.evaluate(shelfState)).open, { timeout: 10_000 }).toBe(6);
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('open');
  await el.getByRole('button', { name: 'Close Paper Boats' }).click();
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('closed');
  expect(errors).toEqual([]);
});

test('bookshelf: playground buttons and controls drive it; a click beside an open book closes it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/bookshelf.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.locator('#surprise').click();
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('open');
  await expect(page.locator('#event-log')).toContainText('open');
  // Click the wall near the top-left corner, beside the book (centred first, clear of the sticky header).
  // The site scrolls smoothly, so centre instantly and check the point is on the shelf before clicking.
  await el.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = (await el.boundingBox())!;
  const beside = { x: box.x + 10, y: box.y + 30 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, beside)).toBe('effect');
  await page.mouse.click(beside.x, beside.y);
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('closed');
  // Turning the lean off keeps the neighbours upright.
  await el.evaluate((n) => n.setAttribute('lean', 'off'));
  await el.evaluate((n) => (n as Shelf).open(2));
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('open');
  expect((await el.evaluate(shelfState)).leans.every((l) => l === 0)).toBe(true);
  await page.locator('#close').click();
  await expect.poll(async () => (await el.evaluate(shelfState)).state, { timeout: 10_000 }).toBe('closed');
  expect(errors).toEqual([]);
});

test('bookshelf opens and closes at once under reduced motion and never nudges on hover', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/bookshelf.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  const spine = el.locator('.spine').nth(2);
  const before = await spine.evaluate((n) => (n.parentElement as HTMLElement).style.transform);
  const box = (await spine.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  expect(await spine.evaluate((n) => (n.parentElement as HTMLElement).style.transform)).toBe(before);
  // Opening is a state change, not an animation.
  await el.evaluate((n) => (n as Shelf).open(2));
  expect(await el.evaluate((n) => [(n as Shelf).state, (n as Shelf).progress])).toEqual(['open', 1]);
  await el.evaluate((n) => (n as Shelf).close());
  expect(await el.evaluate((n) => (n as Shelf).state)).toBe('closed');
});

type Lights = HTMLElement & {
  power: 'on' | 'off';
  lit: number;
  swinging: boolean;
  focusDepth: number;
  bulbCount: number;
  stringCount: number;
  frames: number;
  reducedMotion: boolean;
  bulbs: Array<{ x: number; y: number; z: number; string: number; light: number }>;
  pluck(x?: number, y?: number, strength?: number): boolean;
  switchOff(): void;
  switchOn(): void;
};

/** The nearest string's bulb closest to the middle: its index in `bulbs` and its page position. */
async function middleBulb(page: Page): Promise<{ index: number; x: number; y: number }> {
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = (await el.boundingBox())!;
  const { index, x, y } = await el.evaluate((n) => {
    const lights = n as Lights;
    const mid = lights.clientWidth / 2;
    let best = -1;
    lights.bulbs.forEach((b, i) => {
      if (b.z !== 0) return;
      if (best < 0 || Math.abs(b.x - mid) < Math.abs(lights.bulbs[best]!.x - mid)) best = i;
    });
    return { index: best, x: lights.bulbs[best]!.x, y: lights.bulbs[best]!.y };
  });
  return { index, x: box.x + x, y: box.y + y };
}

test('string lights: a real drag pulls a bulb down and it springs back; a tap plucks; hovering brushes the strings', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/string-lights.html');
  const el = page.locator('#effect');
  const swinging = () => el.evaluate((n) => (n as Lights).swinging);
  const bulbY = (i: number) => el.evaluate((n, i) => (n as Lights).bulbs[i]!.y, i);
  expect(await el.evaluate((n) => (n as Lights).stringCount)).toBe(4);
  expect(await swinging()).toBe(false);

  // Press on a bulb and pull it down: it follows (as far as the wire allows), then swings back when let go.
  const bulb = await middleBulb(page);
  const rest = await bulbY(bulb.index);
  await page.mouse.move(bulb.x, bulb.y);
  await expect(el).toHaveAttribute('data-wire-hover', '');
  await page.mouse.down();
  await expect(el).toHaveAttribute('data-wire-held', '');
  await page.mouse.move(bulb.x + 6, bulb.y + 36, { steps: 8 });
  await expect.poll(() => bulbY(bulb.index)).toBeGreaterThan(rest + 10);
  await page.mouse.up();
  await expect(el).not.toHaveAttribute('data-wire-held');
  expect(await swinging()).toBe(true);
  await expect.poll(swinging, { timeout: 15_000 }).toBe(false);

  // A tap is a pluck.
  const again = await middleBulb(page);
  await page.mouse.click(again.x, again.y);
  await expect.poll(swinging).toBe(true);
  await expect.poll(swinging, { timeout: 15_000 }).toBe(false);

  // Hovering across the strings brushes them.
  const box = (await el.boundingBox())!;
  for (let i = 0; i <= 14; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.04), again.y - 6);
  await expect.poll(swinging).toBe(true);
  await page.mouse.move(0, 0);
  expect(errors).toEqual([]);
});

test('string lights: the power button switches with an event while the filaments cool and warm; focus racks; controls apply', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/string-lights.html');
  const el = page.locator('#effect');
  const lit = () => el.evaluate((n) => (n as Lights).lit);
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __powers: string[] }).__powers = log;
    document.getElementById('effect')!.addEventListener('ane-string-lights-change', (e) => log.push((e as CustomEvent<{ power: string }>).detail.power));
  });
  expect(await lit()).toBe(1);
  await page.locator('#power').click();
  await expect(el).toHaveAttribute('power', 'off');
  await expect(page.locator('#power')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(lit, { timeout: 5_000 }).toBe(0);
  await page.locator('#power').click();
  await expect(page.locator('#power')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(lit, { timeout: 8_000 }).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __powers: string[] }).__powers)).toEqual(['off', 'on']);

  // Rack focus to the far strings and back.
  await page.locator('#rack').click();
  await expect(el).toHaveAttribute('focus', '1');
  await expect.poll(() => el.evaluate((n) => (n as Lights).focusDepth), { timeout: 8_000 }).toBe(1);
  await page.locator('#rack').click();
  await expect(el).toHaveAttribute('focus', '0');

  // Controls write attributes and the snippet.
  await page.getByLabel('Pattern').selectOption('chase');
  await expect(el).toHaveAttribute('pattern', 'chase');
  await expect(page.locator('#code-snippet')).toContainText('pattern="chase"');
  await page.getByLabel('Colour').selectOption('multicolour');
  await expect(el).toHaveAttribute('color', /#ff5a5f/);
  await expect(page.locator('#code-snippet')).toContainText('color="#ff5a5f, #ffc93c');
  await page.getByRole('button', { name: 'edison', exact: true }).click();
  await expect(el).toHaveAttribute('bulb', 'edison');
  await page.getByRole('button', { name: 'curtain', exact: true }).click();
  await expect(el).toHaveAttribute('layout', 'curtain');
  await expect(el).toHaveAttribute('bulb', 'fairy');
  await expect.poll(() => el.evaluate((n) => (n as Lights).stringCount)).toBeGreaterThan(4);
  expect(errors).toEqual([]);
});

test('string lights under reduced motion: still, switched at once, and the pointer moves nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/string-lights.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const frames = () => el.evaluate((n) => (n as Lights).frames);
  const before = await frames();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  expect(await frames()).toBe(before);
  await el.evaluate((n) => (n as Lights).switchOff());
  expect(await el.evaluate((n) => (n as Lights).lit)).toBe(0);
  await el.evaluate((n) => (n as Lights).switchOn());
  expect(await el.evaluate((n) => (n as Lights).lit)).toBe(1);
  const bulb = await middleBulb(page);
  await page.mouse.move(bulb.x, bulb.y);
  await page.mouse.down();
  await page.mouse.move(bulb.x + 5, bulb.y + 40, { steps: 5 });
  await page.mouse.up();
  expect(await el.evaluate((n) => (n as Lights).swinging)).toBe(false);
  expect(await el.evaluate((n) => (n as Lights).pluck())).toBe(false);
});

type Balloons = HTMLElement & {
  webgl: boolean;
  state: string;
  inflation: number;
  frames: number;
  balloons: { char: string; x: number; y: number; width: number; height: number }[];
  deflate(): void;
  poke(index?: number): void;
};

/** Page coordinates of a balloon centre (the "7" has film right in the middle). */
async function balloonPoint(page: Page, index: number): Promise<{ x: number; y: number }> {
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  const box = (await el.boundingBox())!;
  const b = await el.evaluate((n, i) => (n as Balloons).balloons[i]!, index);
  return { x: box.x + b.x, y: box.y + b.y };
}

test('foil balloons: puff up one after another, a click dents one, a drag carries one and it springs back', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/foil-balloons.html');
  const el = page.locator('#effect');
  const state = () => el.evaluate((n) => (n as Balloons).state);
  const x = (i: number) => el.evaluate((n, i) => (n as Balloons).balloons[i]!.x, i);
  expect(await el.evaluate((n) => (n as Balloons).webgl)).toBe(true);
  expect(await el.evaluate((n) => (n as Balloons).balloons.map((b) => b.char).join(''))).toBe('2027');
  await expect.poll(state, { timeout: 15_000 }).toBe('inflated');
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __pokes: string[] }).__pokes = log;
    document.getElementById('effect')!.addEventListener('ane-foil-balloons-poke', (e) => log.push((e as CustomEvent<{ char: string }>).detail.char));
  });
  const pokes = () => page.evaluate(() => (window as unknown as { __pokes: string[] }).__pokes);

  const seven = await balloonPoint(page, 3);
  await page.mouse.click(seven.x, seven.y);
  expect(await pokes()).toEqual(['7']);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(2500);

  const rest = await x(3);
  const again = await balloonPoint(page, 3);
  await page.mouse.move(again.x, again.y);
  await expect(el).toHaveAttribute('data-over', '');
  await page.mouse.down();
  await page.mouse.move(again.x - 80, again.y + 4, { steps: 8 });
  await expect.poll(() => x(3)).toBeLessThan(rest - 30);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect.poll(() => x(3).then((v) => Math.abs(v - rest)), { timeout: 10_000 }).toBeLessThan(14);
  expect(await pokes()).toEqual(['7']);

  // The frame is a wall: hauled far outward, the balloon stops at the edge instead of being cut off.
  const past = () => el.evaluate((n) => { const b = (n as Balloons).balloons[3]!; return b.x + b.width / 2 - n.clientWidth; });
  const far = await balloonPoint(page, 3);
  await page.mouse.move(far.x, far.y);
  await page.mouse.down();
  await page.mouse.move(far.x + 320, far.y, { steps: 6 });
  await expect.poll(() => x(3)).toBeGreaterThan(rest + 8);
  await page.waitForTimeout(400);
  expect(await past()).toBeLessThan(1);
  await page.mouse.up();
  expect(errors).toEqual([]);
});

test('foil balloons: the playground lets the air out and back, and its menus rewrite the element and the snippet', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/foil-balloons.html');
  const el = page.locator('#effect');
  const state = async () => {
    // A button below the fold scrolls the balloons away, and the loop rests while they are off-screen.
    await el.scrollIntoViewIfNeeded();
    return el.evaluate((n) => (n as Balloons).state);
  };
  await expect.poll(state, { timeout: 15_000 }).toBe('inflated');
  await page.locator('#air').click();
  await expect(el).toHaveAttribute('inflate', '0');
  await expect(page.locator('#air')).toHaveText('Blow them up');
  await expect.poll(state, { timeout: 10_000 }).toBe('deflated');
  await page.locator('#air').click();
  await expect.poll(state, { timeout: 10_000 }).toBe('inflated');

  await page.locator('#text').fill('HI');
  await expect(el).toHaveAttribute('text', 'HI');
  await expect(page.locator('#code-snippet')).toContainText('text="HI"');
  expect(await el.evaluate((n) => (n as Balloons).balloons.map((b) => b.char))).toEqual(['H', 'I']);
  await page.getByRole('button', { name: '100K', exact: true }).click();
  await expect(el).toHaveAttribute('text', '★100K★');
  await page.getByLabel('Foil', { exact: true }).selectOption('holographic');
  await expect(el).toHaveAttribute('color', 'holo');
  await expect(page.locator('#code-snippet')).toContainText('color="holo"');
  await page.getByRole('button', { name: 'cream', exact: true }).click();
  await expect(el).toHaveAttribute('ambient', '#efe4d4');
  await expect(page.locator('#viewport')).toHaveAttribute('data-room', 'cream');
  await expect(page.locator('#code-snippet')).toContainText('ambient="#efe4d4"');
  await page.getByRole('tab', { name: 'React' }).click();
  await expect(page.locator('#code-snippet')).toContainText("import 'ai-native-effects/foil-balloons'");
  expect(errors).toEqual([]);
});

test('foil balloons under reduced motion: full at once, switched instantly, nothing drifts or moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/foil-balloons.html');
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(await el.evaluate((n) => (n as Balloons).state)).toBe('inflated');
  const frames = () => el.evaluate((n) => (n as Balloons).frames);
  const before = await frames();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  expect(await frames()).toBe(before);
  const seven = await balloonPoint(page, 3);
  const rest = await el.evaluate((n) => (n as Balloons).balloons[3]!.x);
  await page.mouse.move(seven.x, seven.y);
  await page.mouse.down();
  await page.mouse.move(seven.x - 60, seven.y, { steps: 5 });
  await page.mouse.up();
  expect(await el.evaluate((n) => (n as Balloons).balloons[3]!.x)).toBe(rest);
  await el.evaluate((n) => (n as Balloons).deflate());
  expect(await el.evaluate((n) => (n as Balloons).state)).toBe('deflated');
  expect(await el.evaluate((n) => (n as Balloons).inflation)).toBe(0);
});

type Globe = HTMLElement & {
  webgl: boolean;
  frames: number;
  energy: number;
  airborne: number;
  settled: boolean;
  offset: { x: number; y: number };
  globe: { x: number; y: number; radius: number };
  shake(strength?: number): void;
  calm(): void;
};

/** Page coordinates of the middle of the glass, after scrolling it into view and settling the snow. */
async function globePoint(page: Page): Promise<{ x: number; y: number; r: number }> {
  const el = page.locator('#effect');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await el.evaluate((n) => (n as Globe).calm());
  const box = (await el.boundingBox())!;
  const g = await el.evaluate((n) => (n as Globe).globe);
  return { x: box.x + g.x, y: box.y + g.y, r: g.radius };
}

test('snow globe: a drag picks it up and shakes the snow, then it comes back down and settles', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/snow-globe.html');
  const el = page.locator('#effect');
  expect(await el.evaluate((n) => (n as Globe).webgl)).toBe(true);
  await el.evaluate((n) => n.setAttribute('settle', '3'));
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __globe: string[] }).__globe = log;
    for (const name of ['shake', 'settle']) document.getElementById('effect')!.addEventListener(`ane-snow-globe-${name}`, () => log.push(name));
  });
  const log = () => page.evaluate(() => (window as unknown as { __globe: string[] }).__globe);
  const offset = () => el.evaluate((n) => (n as Globe).offset);

  const g = await globePoint(page);
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await expect(el).toHaveAttribute('data-drag', '');
  await page.mouse.move(g.x, g.y - 60, { steps: 4 });
  await expect.poll(() => offset().then((o) => o.y)).toBeLessThan(-40);
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(g.x + (i % 2 ? 50 : -50), g.y - 60, { steps: 2 });
    await page.waitForTimeout(100);
  }
  await expect.poll(() => el.evaluate((n) => (n as Globe).airborne)).toBeGreaterThan(300);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect.poll(() => offset().then((o) => Math.hypot(o.x, o.y)), { timeout: 8_000 }).toBe(0);
  await expect.poll(() => el.evaluate((n) => (n as Globe).settled), { timeout: 20_000 }).toBe(true);
  const events = await log();
  expect(events[0]).toBe('shake');
  expect(events.at(-1)).toBe('settle');
  expect(errors).toEqual([]);
});

test('snow globe: keyboard shake, and the playground controls rewrite the element and the snippet', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('effects/snow-globe.html');
  const el = page.locator('#effect');
  const button = page.getByRole('button', { name: /Snow globe with a snowy cabin, engraved “Winter 2026”/ });
  await el.evaluate((n) => (n as Globe).calm());
  await button.press('Enter');
  expect(await el.evaluate((n) => (n as Globe).energy)).toBeGreaterThan(0.8);
  await expect.poll(() => el.evaluate((n) => (n as Globe).airborne)).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'Settle now' }).click();
  expect(await el.evaluate((n) => (n as Globe).airborne)).toBe(0);

  await page.getByRole('button', { name: 'tree', exact: true }).click();
  await expect(el).toHaveAttribute('scene', 'tree');
  await page.getByRole('button', { name: 'oak', exact: true }).click();
  await expect(el).toHaveAttribute('base', 'oak');
  await page.locator('#plate').fill('新年快乐');
  await expect(page.getByRole('button', { name: /a decorated tree, engraved “新年快乐”/ })).toBeVisible();
  await expect(page.locator('#code-snippet')).toContainText('scene="tree" base="oak" size="400px" plate="新年快乐"');
  await page.getByRole('button', { name: '2027', exact: true }).click();
  await expect(el).toHaveAttribute('figure', '2027');
  await expect(page.locator('#code-snippet')).toContainText('figure="2027"');
  await page.getByRole('button', { name: 'A picture' }).click();
  await expect(el).toHaveAttribute('src', /^data:image\/svg/);
  await expect(el).not.toHaveAttribute('figure');
  await expect(page.locator('#code-snippet')).toContainText('src="/your-picture.png"');
  await page.getByRole('button', { name: 'pines', exact: true }).click();
  await expect(el).not.toHaveAttribute('src');
  await page.getByLabel('Width').evaluate((input: HTMLInputElement) => {
    input.value = '300';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => el.boundingBox().then((b) => Math.round(b!.width))).toBe(300);
  await page.getByRole('button', { name: 'paper', exact: true }).click();
  await expect(page.locator('#viewport')).toHaveAttribute('data-room', 'paper');
  await page.getByRole('tab', { name: 'React' }).click();
  await expect(page.locator('#code-snippet')).toContainText("import 'ai-native-effects/snow-globe'");
  expect(errors).toEqual([]);
});

test('snow globe under reduced motion: stills only, and it cannot be dragged', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('effects/snow-globe.html');
  const el = page.locator('#effect');
  const g = await globePoint(page);
  await page.waitForTimeout(400);
  const frames = () => el.evaluate((n) => (n as Globe).frames);
  const before = await frames();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  expect(await frames()).toBe(before);
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await page.mouse.move(g.x + 60, g.y - 40, { steps: 5 });
  await page.mouse.up();
  expect(await el.evaluate((n) => (n as Globe).offset)).toEqual({ x: 0, y: 0 });
  await el.evaluate((n) => (n as Globe).shake());
  const up = await el.evaluate((n) => (n as Globe).airborne);
  expect(up).toBeGreaterThan(100);
  await page.waitForTimeout(600);
  expect(await el.evaluate((n) => (n as Globe).airborne)).toBe(up);
});
