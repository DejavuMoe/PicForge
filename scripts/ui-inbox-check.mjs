// Interface check for the inbox. Run against a served build or pnpm dev:
// PICFORGE_UI_URL, optional PICFORGE_UI_EXECUTABLE. Screenshots go to
// PICFORGE_QA_OUTPUT or a temporary directory. Camera steps use the approved
// fixtures under sample/ and are skipped when absent; the offline step runs only
// where a service worker controls the page (a production build).
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const origin = process.env.PICFORGE_UI_URL || 'http://127.0.0.1:5173';
const output =
  process.env.PICFORGE_QA_OUTPUT || (await mkdtemp(resolve(tmpdir(), 'picforge-inbox-')));
await mkdir(output, { recursive: true });
const fixtures = [
  process.env.PICFORGE_SAMPLE_ANDROID || 'sample/android/1450.jpg',
  process.env.PICFORGE_SAMPLE_IOS_HEIC || 'sample/ios/IMG_1539.HEIC',
  process.env.PICFORGE_SAMPLE_IOS_MOV || 'sample/ios/IMG_1539.MOV',
];
const present = (path) =>
  access(path).then(
    () => true,
    () => false,
  );

const browser = await chromium.launch(
  process.env.PICFORGE_UI_EXECUTABLE ? { executablePath: process.env.PICFORGE_UI_EXECUTABLE } : {},
);
const checks = [];
let shiftPage;
const pass = async (name) => {
  checks.push(name);
  console.log(`PASS: ${name}`);
  if (!shiftPage) return;
  // Content may move in answer to the user, never on its own.
  const shifts = await shiftPage.evaluate(() => window.__shifts.splice(0));
  if (process.env.PICFORGE_SHIFTS)
    for (const shift of shifts) console.log('  shift', JSON.stringify(shift));
  assert.deepEqual(
    shifts.filter((shift) => !shift.input && shift.value >= 0.0005),
    [],
    `layout moved on its own during: ${name}`,
  );
};
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    locale: 'en-US',
  });
  // Stand-ins for what only the system can trigger: the folder picker answers
  // with the origin's private directory, and the launch queue hands its consumer
  // to the check.
  await context.addInitScript(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
    // Every unexpected movement of laid-out content, with what moved.
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        window.__shifts.push({
          value: Math.round(entry.value * 10000) / 10000,
          input: entry.hadRecentInput,
          nodes: entry.sources.map((source) => {
            const el = source.node?.nodeType === 1 ? source.node : source.node?.parentElement;
            const from = source.previousRect;
            const to = source.currentRect;
            return `${el?.className || el?.tagName} ${Math.round(from.x)},${Math.round(from.y)} ${Math.round(from.width)}x${Math.round(from.height)} -> ${Math.round(to.x)},${Math.round(to.y)} ${Math.round(to.width)}x${Math.round(to.height)}`;
          }),
        });
    }).observe({ type: 'layout-shift', buffered: true });
    // A host for WebMCP tools: it keeps what the page registers.
    window.__tools = new Map();
    Object.defineProperty(Document.prototype, 'modelContext', {
      configurable: true,
      value: {
        registerTool: async (tool, options) => {
          window.__tools.set(tool.name, tool);
          options?.signal?.addEventListener('abort', () => window.__tools.delete(tool.name));
        },
      },
    });
    Object.defineProperty(window, 'launchQueue', {
      configurable: true,
      value: { setConsumer: (consumer) => (window.__launch = consumer) },
    });
  });
  const page = await context.newPage();
  shiftPage = page;
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Menus and dialogs animate in; a picture is taken once they are still.
  const shot = async (name) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: resolve(output, `${name}.png`) });
  };
  const open = async () => {
    await page.goto(`${origin}/`);
    await page.locator('.nx-empty').waitFor();
  };
  // Every card has reached an outcome and nothing is waiting to start.
  const settled = (count, timeout = 60000) =>
    page.waitForFunction(
      (n) => {
        const stats = [...document.querySelectorAll('.nx-stat')];
        return (
          stats.length === n &&
          stats.every((el) => ['done', 'larger', 'error', 'cancelled'].includes(el.dataset.tone))
        );
      },
      count,
      { timeout },
    );
  const tones = () =>
    page.locator('.nx-stat').evaluateAll((stats) => stats.map((el) => el.dataset.tone));
  // Nothing scrolls sideways, and the fixed dock, its open menu and the dialog
  // (which never widen the page) stay inside the viewport with their labels whole.
  const fits = async (label) =>
    assert.deepEqual(
      await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const out = [];
        if (document.documentElement.scrollWidth > width) out.push('page');
        for (const el of document.querySelectorAll(
          '.nx-dock, .nx-dock > *, .nx-tool[data-open] .nx-pop, .nx-tool[data-open] .nx-pop *, .nx-modal',
        )) {
          const box = el.getBoundingClientRect();
          if (!box.width) continue;
          if (box.left < -0.5 || box.right > width + 0.5 || el.scrollWidth > el.clientWidth + 1)
            out.push(`${el.className} ${el.textContent.slice(0, 20)}`);
        }
        return out;
      }),
      [],
      `outside the viewport: ${label}`,
    );
  // Pictures drawn in the page, so no personal media is needed: `noise` is hard
  // to compress, `flat` is trivially small.
  const addDrawn = (specs, on = page) =>
    on.evaluate(async (specs) => {
      const transfer = new DataTransfer();
      for (const { name, kind, width, height } of specs) {
        if (kind === 'text') {
          transfer.items.add(new File(['not a picture'], name, { type: 'text/plain' }));
          continue;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (kind === 'noise') {
          const image = context.createImageData(width, height);
          let seed = 1;
          for (let i = 0; i < image.data.length; i += 1) {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            image.data[i] = i % 4 === 3 ? 255 : (seed >>> 16) & 255;
          }
          context.putImageData(image, 0, 0);
        } else {
          const gradient = context.createLinearGradient(0, 0, width, height);
          gradient.addColorStop(0, '#2b5d8a');
          gradient.addColorStop(1, '#e8c07a');
          context.fillStyle = gradient;
          context.fillRect(0, 0, width, height);
        }
        const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
        transfer.items.add(new File([blob], name, { type: 'image/png' }));
      }
      const input = document.querySelector('[data-testid="inbox-file-input"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, specs);
  const chip = (index) => page.locator('.nx-dock .nx-tool').nth(index).locator('.nx-chip');
  const outputs = () => page.locator('.nx-file .nx-cut').allTextContents();

  await open();
  assert.equal(await page.locator('.nx-foot a').count(), 2);
  await shot('empty-light');
  // The agent reference opens from the footer; Escape closes it and gives focus back.
  await page.locator('.nx-foot-api').click();
  await page.locator('.nx-guide').waitFor();
  await shot('guide-light');
  await page.keyboard.press('Escape');
  await page.locator('.nx-guide').waitFor({ state: 'detached' });
  assert.ok(await page.locator('.nx-foot-api').evaluate((key) => key === document.activeElement));
  // A file dragged over the page: the frame marches, a halo follows the pointer,
  // the title says what letting go will do, and leaving puts everything back.
  const dragged = (type, x, y) =>
    page.evaluate(
      ([type, x, y]) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
        document
          .querySelector('.nx')
          .dispatchEvent(
            new DragEvent(type, {
              dataTransfer: transfer,
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
            }),
          );
      },
      [type, x, y],
    );
  await dragged('dragenter', 500, 300);
  await dragged('dragover', 520, 320);
  await page.locator('.nx-drop rect').waitFor();
  await dragged('dragover', 520, 320);
  assert.equal(await page.locator('.nx-empty h1').innerText(), 'Drop to add');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.nx-halo');
    const pixel = canvas
      .getContext('2d')
      .getImageData(520 * devicePixelRatio, 320 * devicePixelRatio, 4, 4).data;
    return pixel.some((value) => value > 0);
  });
  await shot('drag-light');
  await dragged('dragleave', 0, 0);
  await page.locator('.nx-halo').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.nx-empty h1').innerText(), 'Add files');
  await pass('empty state with footer');

  await addDrawn([
    { name: 'noise.png', kind: 'noise', width: 1200, height: 900 },
    { name: 'flat.png', kind: 'flat', width: 800, height: 600 },
    { name: 'notes.txt', kind: 'text' },
  ]);
  // The first result arrives by refinement over the card's picture, then the overlay goes.
  await page.locator('.nx-refine').first().waitFor();
  await page.screenshot({ path: resolve(output, 'refine-light.png') });
  await page.locator('.nx-toast').waitFor();
  await settled(2);
  await page.locator('.nx-refine').first().waitFor({ state: 'detached' });
  assert.deepEqual(await tones(), ['done', 'done']);
  await shot('board-light');
  await pass('drawn pictures compress; an unsupported file is reported and skipped');

  // One scale of sizes: the keys of a row are one height, whatever they do.
  const heights = (selector) =>
    page
      .locator(selector)
      .evaluateAll((keys) => [
        ...new Set(keys.map((key) => Math.round(key.getBoundingClientRect().height))),
      ]);
  assert.deepEqual(await heights('.nx-dock .nx-chip, .nx-dock > button'), [40]);
  assert.deepEqual(
    await heights('.nx-brand, .nx-read > .nx-cut, .nx-top > .nx-quiet, .nx-prefs .nx-icon'),
    [30],
  );
  await pass('dock keys are 40 px and header keys 30 px');

  // Batch format, then one image's own format and back.
  await chip(0).click();
  await shot('menu-format-light');
  const box = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      });
  await page.locator('.nx-dock .nx-opt', { hasText: 'WebP' }).click();
  await page.locator('.nx-card[data-stale]').first().waitFor();
  assert.match(await page.locator('.nx-card[data-stale] .nx-stat em').first().innerText(), /%/);
  const still = { dock: await box('.nx-dock'), card: await box('.nx-card') };
  await settled(2);
  assert.equal(await page.locator('.nx-card[data-stale]').count(), 0);
  assert.deepEqual({ dock: await box('.nx-dock'), card: await box('.nx-card') }, still);
  const first = page.locator('.nx-open').first();
  await first.focus();
  await first.press('Enter');
  await page.locator('.nx-modal').waitFor();
  await page.locator('.nx-cmp').waitFor();
  assert.deepEqual(await outputs(), ['noise.webp']);
  await shot('detail-light');
  await page.locator('.nx-info .nx-seg button', { hasText: 'PNG' }).click();
  await page.locator('.nx-file .nx-cut', { hasText: 'noise.png' }).waitFor();
  await page.getByRole('button', { name: 'Use the batch format', exact: true }).click();
  await page.locator('.nx-file .nx-cut', { hasText: 'noise.webp' }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.locator('.nx-info h2', { hasText: 'flat.png' }).waitFor();
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await page.locator('.nx-info h2', { hasText: 'noise.png' }).waitFor();
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.documentElement).overflow),
    'hidden',
  );
  // Actual size: the frame shows the result until the original is held.
  await page.getByRole('button', { name: '100%', exact: true }).click();
  const frame = page.locator('.nx-actual');
  const shownIn = () =>
    frame.evaluate((el) => [el.style.backgroundImage, el.style.backgroundPosition]);
  const [resultUrl, centre] = await shownIn();
  assert.equal(centre, '50% 50%');
  const peek = page.getByRole('button', { name: 'Hold for original', exact: true });
  await peek.dispatchEvent('pointerdown');
  assert.notEqual((await shownIn())[0], resultUrl);
  assert.match(await frame.locator('.nx-tag').innerText(), /Original/);
  await peek.dispatchEvent('pointerup');
  assert.equal((await shownIn())[0], resultUrl);
  const area = await frame.boundingBox();
  await page.mouse.move(area.x + 200, area.y + 200);
  await page.mouse.down();
  await page.mouse.move(area.x + 120, area.y + 160, { steps: 4 });
  await page.mouse.up();
  const [, panned] = await shownIn();
  assert.notEqual(panned, '50% 50%');
  await shot('detail-actual-light');
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await page.locator('.nx-cmp').waitFor();
  // Tab stays inside the dialog.
  for (let presses = 0; presses < 14; presses += 1) {
    await page.keyboard.press('Tab');
    assert.ok(
      await page.evaluate(() => !!document.activeElement.closest('.nx-modal')),
      'focus left the dialog',
    );
  }
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.nx-modal').waitFor({ state: 'detached' });
  await first.click();
  await page.locator('.nx-modal').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.nx-modal').waitFor({ state: 'detached' });
  assert.ok(await first.evaluate((card) => card === document.activeElement));
  await pass('batch format without blanking the board, per-image format, stepping, closing');

  // Longest side: Escape abandons a draft without closing the menu; Enter applies.
  await chip(2).click();
  await shot('menu-size-light');
  const side = page.locator('.nx-num');
  await side.fill('999');
  await side.press('Escape');
  assert.equal(await side.inputValue(), '');
  assert.equal(await chip(2).getAttribute('aria-expanded'), 'true');
  await side.fill('400');
  await side.press('Enter');
  await page.waitForFunction(() => document.querySelector('.nx-stat')?.dataset.tone !== 'done');
  await settled(2);
  assert.match(await chip(2).innerText(), /≤ 400 px/);
  await page.keyboard.press('Escape');
  await first.click();
  await page.locator('.nx-cmp').waitFor();
  const natural = await page
    .locator('.nx-cmp img')
    .nth(1)
    .evaluate(async (image) => {
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    });
  assert.deepEqual(natural, [400, 300]);
  await page.keyboard.press('Escape');
  await chip(2).click();
  await page.locator('.nx-spop .nx-seg').first().locator('button').first().click();
  await page.waitForFunction(() => document.querySelector('.nx-stat')?.dataset.tone !== 'done');
  await settled(2);
  assert.doesNotMatch(await chip(2).innerText(), /px/);
  await pass('longest side resizes without enlarging; a preset clears it');

  // Size limit: the noisy picture needs a lower quality to fit.
  await page.keyboard.press('Escape');
  await chip(0).click();
  await page.locator('.nx-dock .nx-opt', { hasText: 'JPEG' }).click();
  await chip(2).click();
  await page.locator('.nx-spop .nx-seg').nth(1).locator('button', { hasText: '200' }).click();
  await page.waitForFunction(() => document.querySelector('.nx-stat')?.dataset.tone !== 'done');
  await settled(2);
  await page.keyboard.press('Escape');
  await first.click();
  await page.locator('.nx-modal').waitFor();
  await page
    .getByText(/Quality lowered to \d+ to fit/)
    .waitFor({ timeout: 5000 })
    .catch(async (error) => {
      console.error(await page.locator('.nx-info').innerText());
      throw error;
    });
  await page.locator('.nx-cmp img').nth(1).waitFor();
  const fittedBytes = await page.evaluate(async () => {
    const image = document.querySelectorAll('.nx-cmp img')[1];
    return (await (await fetch(image.src)).blob()).size;
  });
  assert.ok(fittedBytes <= 200 * 1024, `fitted output is ${fittedBytes} bytes`);
  await shot('detail-fitted-light');
  await page.keyboard.press('Escape');
  await chip(2).click();
  await page.locator('.nx-spop .nx-seg').nth(1).locator('button').first().click();
  await page.keyboard.press('Escape');
  await settled(2);
  await pass(`size limit lowers quality to fit (${fittedBytes} bytes)`);

  // Cancel everything while it waits, then bring it back with one action.
  const idle = await box('.nx-dock');
  await chip(1).click();
  await page.locator('.nx-slide').press('ArrowLeft');
  const cancel = page.getByRole('button', { name: 'Cancel processing', exact: true });
  await cancel.waitFor();
  assert.deepEqual(await box('.nx-dock'), idle);
  // Cancel is a key to press: raised and whole, never the look of an unavailable one.
  assert.deepEqual(
    await cancel.evaluate((key) => {
      const style = getComputedStyle(key);
      return [style.opacity, style.boxShadow !== 'none'];
    }),
    ['1', true],
  );
  await cancel.click();
  await page.keyboard.press('Escape');
  await settled(2);
  assert.deepEqual(await tones(), ['cancelled', 'cancelled']);
  assert.deepEqual(await box('.nx-dock'), idle);
  await shot('board-cancelled-light');
  // Nothing to save: the keys that would are unavailable, and look it in one way.
  assert.deepEqual(
    await page
      .locator('.nx-dock button:disabled')
      .evaluateAll((keys) => keys.map((key) => getComputedStyle(key).opacity)),
    ['0.4', '0.4'],
  );
  await page.getByRole('button', { name: 'Retry (2)', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('.nx-stat')?.dataset.tone !== 'cancelled',
  );
  await settled(2);
  assert.deepEqual(await tones(), ['done', 'done']);
  assert.equal(await page.getByRole('button', { name: /^Retry/ }).count(), 0);
  assert.deepEqual(await box('.nx-dock'), idle);
  await pass('cancel all, then retry all, with the dock holding still');

  // Results go into a folder; a second save never overwrites the first.
  const folder = page.getByRole('button', { name: 'Save to a folder', exact: true });
  const listing = () =>
    page.evaluate(async () => {
      const names = [];
      for await (const name of (await navigator.storage.getDirectory()).keys()) names.push(name);
      return names.sort();
    });
  await folder.click();
  await page.locator('.nx-toast', { hasText: 'Files saved to the folder: 2' }).waitFor();
  assert.deepEqual(await listing(), ['flat.jpg', 'noise.jpg']);
  const saved = page.locator('.nx-toast', { hasText: 'Files saved to the folder: 2' });
  await saved.waitFor({ state: 'detached' });
  await folder.click();
  await saved.waitFor();
  assert.deepEqual(await listing(), ['flat (2).jpg', 'flat.jpg', 'noise (2).jpg', 'noise.jpg']);
  const written = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await (await root.getFileHandle('noise (2).jpg')).getFile();
    const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    for await (const name of root.keys()) await root.removeEntry(name);
    return [file.size > 1000, head[0], head[1]];
  });
  assert.deepEqual(written, [true, 0xff, 0xd8]);
  await pass('save to a folder without overwriting');

  // The same inbox through its agent tools.
  const tool = (name, input = {}) =>
    page.evaluate(
      async ([name, input]) => {
        try {
          // A host passes JSON in and serialises what comes back.
          return JSON.parse(JSON.stringify(await window.__tools.get(name).execute(input)));
        } catch (error) {
          return { failed: error.message };
        }
      },
      [name, input],
    );
  assert.deepEqual(await page.evaluate(() => [...window.__tools.keys()]), [
    'picforge_list',
    'picforge_configure',
    'picforge_set_item',
    'picforge_wait',
    'picforge_inspect',
    'picforge_download',
    'picforge_retry',
    'picforge_remove',
  ]);
  const listed = await tool('picforge_list');
  assert.equal(listed.settings.format, 'jpeg');
  assert.deepEqual(
    listed.items.map((item) => [item.name, item.kind, item.state, item.outputs[0].name]),
    [
      ['noise.png', 'image', 'done', 'noise.jpg'],
      ['flat.png', 'image', 'done', 'flat.jpg'],
    ],
  );
  const [noisy, flat] = listed.items.map((item) => item.id);
  assert.match((await tool('picforge_configure', { quality: 500 })).failed, /quality must be/);
  assert.match((await tool('picforge_set_item', { id: 'nope', format: 'png' })).failed, /No item/);
  const configured = await tool('picforge_configure', {
    format: 'webp',
    quality: 60,
    longestSide: 300,
  });
  assert.deepEqual(
    [configured.settings.format, configured.settings.quality, configured.settings.longestSide],
    ['webp', 60, 300],
  );
  assert.equal((await tool('picforge_set_item', { id: flat, format: 'png' })).format, 'png');
  const waited = await tool('picforge_wait');
  assert.deepEqual(
    waited.items.map((item) => [item.state, item.outputs[0].name, item.outputs[0].width]),
    [
      ['done', 'noise.webp', 300],
      ['done', 'flat.png', 300],
    ],
  );
  // The interface shows what the agent changed.
  assert.match(await chip(0).innerText(), /WebP/);
  assert.match(await chip(1).innerText(), /60/);
  assert.deepEqual(await tool('picforge_inspect', { id: noisy }), {
    name: 'noise.png',
    recorded: {},
  });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    tool('picforge_download', { id: flat }),
  ]);
  assert.equal(download.suggestedFilename(), 'flat.png');
  await download.cancel();
  await tool('picforge_set_item', { id: flat, format: null });
  await tool('picforge_configure', { format: 'jpeg', quality: 74, scalePercent: 100 });
  await tool('picforge_wait');
  await settled(2);
  await pass('agent tools list, configure, wait, inspect and download through a stand-in host');

  // Camera fixtures: a Live Photo pair and a Motion Photo.
  let cards = 2;
  if ((await Promise.all(fixtures.map(present))).every(Boolean)) {
    await page.locator('[data-testid="inbox-file-input"]').setInputFiles(fixtures);
    cards = 4;
    await settled(cards, 180000);
    assert.deepEqual(await tones(), Array(cards).fill('done'));
    const live = page.locator('.nx-open', { hasText: 'Live Photo' });
    await live.click();
    await page.locator('.nx-modal').waitFor();
    assert.equal((await outputs()).length, 2);
    await page.locator('.nx-info .nx-seg button', { hasText: 'Motion Photo' }).click();
    await page.locator('.nx-file .nx-cut', { hasText: '.MP.jpg' }).waitFor({ timeout: 180000 });
    assert.equal((await outputs()).length, 1);
    await page.keyboard.press('Escape');
    // The dock offers Live Photo settings beside the image ones; a change redoes
    // the Live Photo and leaves the images alone.
    const liveChip = page.locator('.nx-dock .nx-chip', { hasText: 'Live Photo' });
    await liveChip.click();
    await shot('menu-live-light');
    await page.locator('.nx-dock .nx-seg button', { hasText: 'Smaller' }).click();
    await page.locator('.nx-card[data-busy]').first().waitFor();
    assert.equal(await page.locator('.nx-card[data-busy]').count(), 1);
    await page.keyboard.press('Escape');
    await settled(cards, 180000);
    // A JPEG and an MP4 of one name are joined into a Motion Photo as they are.
    await page.evaluate(async () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.id = 'inbox-check-pair';
      input.hidden = true;
      document.body.append(input);
    });
    await page.locator('#inbox-check-pair').setInputFiles([fixtures[1], fixtures[2]]);
    await page.evaluate(async () => {
      const { outputs } = await window.picforge.run({
        operation: { type: 'live.convert' },
        inputs: [...document.querySelector('#inbox-check-pair').files],
      });
      const transfer = new DataTransfer();
      for (const output of outputs)
        transfer.items.add(
          new File([output.blob], `joined.${output.role === 'video' ? 'mp4' : 'jpg'}`, {
            type: output.blob.type,
          }),
        );
      const input = document.querySelector('[data-testid="inbox-file-input"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    cards = 5;
    await settled(cards, 180000);
    const joined = page.locator('.nx-open', { hasText: 'Photo + video' });
    assert.match(await joined.innerText(), /Joined as is/);
    await joined.click();
    await page.locator('.nx-file .nx-cut', { hasText: 'joined.MP.jpg' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.nx-open', { hasText: 'Motion Photo' }).last().click();
    await page.locator('.nx-view').waitFor();
    await page.locator('.nx-view button').nth(1).click();
    await page.locator('.nx-clip video').waitFor();
    await shot('detail-video-light');
    await page.keyboard.press('Escape');
    await pass('Live Photo converts, becomes a Motion Photo; Motion Photo gives its video');

    // A photo that carries camera details, made here from the HEIC fixture.
    await page.evaluate(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'inbox-check-source';
      input.hidden = true;
      document.body.append(input);
    });
    await page.locator('#inbox-check-source').setInputFiles(fixtures[1]);
    await page.evaluate(async () => {
      const { outputs } = await window.picforge.run({
        operation: {
          type: 'compress',
          settings: { resize: { enabled: true, mode: 'percentage', percentage: 10 } },
          keepMetadata: 'all',
        },
        inputs: [...document.querySelector('#inbox-check-source').files],
      });
      const transfer = new DataTransfer();
      transfer.items.add(new File([outputs[0].blob], 'photo.jpg', { type: 'image/jpeg' }));
      const input = document.querySelector('[data-testid="inbox-file-input"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    cards = 6;
    await settled(cards);
    const photo = page.locator('.nx-open', { hasText: 'photo.jpg' });
    const recorded = async (choice, fate) => {
      if (choice) {
        await chip(0).click();
        await page.locator('.nx-fpop .nx-seg button', { hasText: choice }).click();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() =>
          [...document.querySelectorAll('.nx-stat')].some((el) => el.dataset.tone !== 'done'),
        );
        await settled(cards);
      }
      await photo.click();
      await page.locator('.nx-exif').waitFor();
      await page.locator('.nx-cmp img').nth(1).waitFor();
      assert.match(await page.locator('.nx-exif').innerText(), /iPhone/);
      await page.locator('.nx-exif .nx-meta', { hasText: fate }).waitFor();
      const summary = await page.evaluate(async () => {
        const image = document.querySelectorAll('.nx-cmp img')[1];
        return window.picforge.inspect(await (await fetch(image.src)).blob());
      });
      if (choice === 'Keep all') await shot('detail-metadata-light');
      await page.keyboard.press('Escape');
      return summary;
    };
    assert.deepEqual(await recorded(null, 'Removed from the result.'), {});
    const all = await recorded('Keep all', 'Kept in the result.');
    assert.match(all.model, /iPhone/);
    const bare = await recorded(
      'No location',
      all.location ? 'Kept in the result, without the location.' : 'Kept in the result.',
    );
    assert.equal(bare.location, undefined);
    assert.equal(bare.model, all.model);
    await chip(0).click();
    await shot('menu-format-metadata-light');
    await page.locator('.nx-fpop .nx-seg button', { hasText: 'Remove' }).click();
    await page.keyboard.press('Escape');
    await settled(cards);
    await pass('camera details are shown, removed by default, kept with or without the location');
  } else console.log('SKIP: camera fixtures absent');

  // Dark theme over the same states.
  await page.locator('.nx-prefs > button.nx-icon').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.pfTheme), 'dark');
  await shot('board-dark');
  for (const [index, name] of [
    [0, 'format'],
    [1, 'quality'],
    [2, 'size'],
  ]) {
    await chip(index).click();
    await shot(`menu-${name}-dark`);
    await page.keyboard.press('Escape');
  }
  await first.click();
  await page.locator('.nx-cmp').waitFor();
  await shot('detail-dark');
  await page.keyboard.press('Escape');
  await pass('dark theme');

  // Phone width: nothing scrolls sideways, in any language.
  await page.setViewportSize({ width: 390, height: 780 });
  await fits('board');
  // More cards than fit: the page scrolls.
  const scroll = await page.evaluate(async () => {
    window.scrollTo(0, 99999);
    await new Promise((done) => requestAnimationFrame(done));
    const moved = window.scrollY;
    window.scrollTo(0, 0);
    return [document.documentElement.scrollHeight > window.innerHeight, moved > 0];
  });
  assert.deepEqual(scroll, [true, true]);
  await shot('phone-board-dark');
  for (const language of ['zh-CN', 'zh-TW', 'ja', 'ko', 'en']) {
    await page.locator('.nx-lang > .nx-icon').click();
    await page.locator(`.nx-lang .nx-opt[lang="${language}"]`).click();
    await page.waitForFunction((code) => document.documentElement.lang === code, language);
    await fits(`board in ${language}`);
    assert.equal(
      await page.locator('.nx-dock').evaluate((dock) => /inbox\./.test(dock.innerText)),
      false,
    );
    await chip(2).click();
    await fits(`size menu in ${language}`);
    await shot(`phone-size-${language}`);
    await page.keyboard.press('Escape');
  }
  await first.click();
  await page.locator('.nx-modal').waitFor();
  await fits('detail');
  await shot('phone-detail-dark');
  await page.keyboard.press('Escape');
  await page.locator('.nx-prefs > button.nx-icon').click();
  await shot('phone-board-light');
  await pass('390 px without sideways scrolling in five languages');
  await page.evaluate(() => {
    localStorage.removeItem('picforge-color-mode');
    localStorage.removeItem('picforge.language');
  });

  // Touch: every target is at least 38 px, and a choice never moves the control under the finger.
  const touch = await browser.newContext({
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
  });
  try {
    const phone = await touch.newPage();
    phone.on('pageerror', (error) => errors.push(error.message));
    await phone.goto(`${origin}/`);
    await phone.locator('.nx-empty').waitFor();
    assert.ok(await phone.evaluate(() => matchMedia('(pointer: coarse)').matches));
    const photo = async (name) => {
      await phone.waitForTimeout(350);
      await phone.screenshot({ path: resolve(output, `${name}.png`) });
    };
    // Laid-out heights, so a dialog still scaling in measures the same. Links set in
    // a line of text keep the line and are measured by their reach below.
    const small = () =>
      phone.evaluate(() =>
        [...document.querySelectorAll('.nx button, .nx a, .nx input:not([type="file"])')]
          .filter((el) => !el.closest('.nx-lab, .nx-note'))
          .filter((el) => getComputedStyle(el).visibility !== 'hidden')
          .map((el) => [el.className || el.textContent, el.offsetHeight])
          .filter(([, height]) => height > 0 && height < 38),
      );
    assert.deepEqual(await small(), [], 'small targets in the empty state');
    await photo('touch-empty-light');
    await addDrawn([{ name: 'noise.png', kind: 'noise', width: 400, height: 300 }], phone);
    await phone.waitForFunction(() => document.querySelector('.nx-stat')?.dataset.tone === 'done');
    assert.deepEqual(await small(), [], 'small targets on the board');
    await photo('touch-board-light');
    await phone.locator('.nx-open').tap();
    await phone.locator('.nx-cmp').waitFor();
    assert.deepEqual(await small(), [], 'small targets in the dialog');
    const formats = phone.locator('.nx-info .nx-seg');
    await formats.scrollIntoViewIfNeeded();
    // The dialog has finished scaling in, so the two boxes differ only if the layout does.
    await phone
      .locator('.nx-modal')
      .evaluate((modal) => Promise.all(modal.getAnimations().map((motion) => motion.finished)));
    const before = await formats.boundingBox();
    await formats.locator('button', { hasText: 'PNG' }).tap();
    const back = phone.locator('.nx-info .nx-lab .nx-link');
    await back.waitFor();
    assert.deepEqual(await formats.boundingBox(), before, 'the format keys moved under the finger');
    assert.deepEqual(
      await back.evaluate((link) => {
        const { left, top, bottom, width } = link.getBoundingClientRect();
        const reached = (y) => document.elementFromPoint(left + width / 2, y) === link;
        return [reached(top - 12), reached(bottom + 8)];
      }),
      [true, true],
      'the link back to the batch format is a small target',
    );
    await photo('touch-detail-light');
    await pass('touch targets are 38 px or more and a choice leaves the keys where they are');
  } finally {
    await touch.close();
  }

  // Offline: the shell and an engine already used keep working.
  await page.setViewportSize({ width: 1280, height: 860 });
  const controlled = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator) || !(await navigator.serviceWorker.getRegistration()))
      return false;
    await navigator.serviceWorker.ready;
    return true;
  });
  if (controlled) {
    // Opened by the system with a file, and shared to from another app.
    await open();
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      canvas.getContext('2d').fillRect(8, 8, 48, 48);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      window.__launch({ files: [{ getFile: async () => new File([blob], 'opened.png') }] });
      const form = new FormData();
      form.append('files', new File([blob], 'shared one.png', { type: 'image/png' }));
      form.append('files', new File([blob], 'shared-two.png', { type: 'image/png' }));
      await fetch('/share', { method: 'POST', body: form, redirect: 'manual' });
    });
    await settled(1);
    assert.match(await page.locator('.nx-card').innerText(), /opened\.png/);
    await page.goto(`${origin}/?shared=1`);
    await settled(2);
    assert.deepEqual(await page.locator('.nx-card .nx-cut').allTextContents(), [
      'shared one.png',
      'shared-two.png',
    ]);
    assert.equal(new URL(page.url()).search, '');
    assert.equal(await page.evaluate(() => caches.has('picforge-share')), false);
    await pass('files opened with the app and files shared to it arrive in the inbox');

    await open();
    await context.setOffline(true);
    await open();
    await addDrawn([{ name: 'offline.png', kind: 'flat', width: 640, height: 480 }]);
    await settled(1);
    assert.deepEqual(await tones(), ['done']);
    await context.setOffline(false);
    await addDrawn([{ name: 'second.png', kind: 'flat', width: 320, height: 240 }]);
    await settled(2);
    await page.locator('.nx-card').first().hover();
    await page.getByRole('button', { name: 'Remove from list: offline.png', exact: true }).click();
    await page.locator('.nx-card', { hasText: 'offline.png' }).waitFor({ state: 'detached' });
    assert.deepEqual(await page.locator('.nx-card .nx-cut').allTextContents(), ['second.png']);
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await page.getByRole('button', { name: 'Remove all 1?', exact: true }).click();
    await page.locator('.nx-zone').waitFor();
    await pass('offline reload and compression; removing from a card and clearing');
  } else console.log('SKIP: no service worker here, offline not checked');

  assert.deepEqual(errors, []);
  console.log(`\n${checks.length} checks passed. Screenshots: ${output}`);
} finally {
  await browser.close();
}
