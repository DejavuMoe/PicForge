// Compression review gate. Start pnpm dev first. Fixtures and captures stay temporary.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
const output =
  process.env.PICFORGE_QA_OUTPUT || (await mkdtemp(resolve(tmpdir(), 'picforge-compression-')));
await mkdir(output, { recursive: true });
const origin = process.env.PICFORGE_UI_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch(
  process.env.PICFORGE_UI_EXECUTABLE ? { executablePath: process.env.PICFORGE_UI_EXECUTABLE } : {},
);
const report = { browser: browser.version(), layouts: [], checks: [] };
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/?tool=home`);
  await page.getByRole('button', { name: 'Choose files', exact: true }).waitFor();
  assert.equal(
    await page.locator('[data-active-tool]').getAttribute('data-active-tool'),
    'compression',
  );
  assert.equal(await page.locator('.pf-landing').count(), 0);
  // Six actual PNG encodes, including portrait, very wide, transparent, and a long Unicode name.
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    const colors = ['#307b87', '#c2ab81', '#4c6851', '#bd714c', '#3b516b', '#a19eae'];
    for (let i = 0; i < 6; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = i === 4 ? 2400 : 800;
      canvas.height = i === 3 ? 1200 : i === 4 ? 200 : 600;
      const ctx = canvas.getContext('2d');
      if (i !== 5) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.fillStyle = '#ece7d5';
      ctx.beginPath();
      ctx.arc(canvas.width * 0.66, canvas.height * 0.32, canvas.height * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#263a34';
      ctx.beginPath();
      ctx.moveTo(0, canvas.height);
      ctx.lineTo(0, canvas.height * 0.65);
      ctx.lineTo(canvas.width * 0.3, canvas.height * 0.4);
      ctx.lineTo(canvas.width * 0.65, canvas.height * 0.8);
      ctx.lineTo(canvas.width, canvas.height * 0.5);
      ctx.lineTo(canvas.width, canvas.height);
      ctx.fill();
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      dt.items.add(
        new File(
          [blob],
          i === 0
            ? '相片_Landscape_2026-11-11_extremely-long-shared-prefix_09-45.png'
            : `Landscape_${i + 1}.png`,
          { type: 'image/png' },
        ),
      );
    }
    const input = document.querySelector('[data-testid=add-file-input]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.evaluate(async () => {
    const { useFileStore } = await import('/src/stores/fileStore.ts');
    const { useSettingsStore } = await import('/src/stores/settingsStore.ts');
    const { isResultExportable } = await import('/src/utils/exportManifest.ts');
    // waitForFunction polls synchronously; load modules before giving it a predicate.
    window.isCompressionReady = () => {
      return (
        useFileStore.getState().files.length > 0 &&
        useFileStore
          .getState()
          .files.every((f) => isResultExportable(f, useSettingsStore.getState().settings))
      );
    };
  });
  const done = () =>
    page.waitForFunction(() => window.isCompressionReady(), null, { timeout: 60000 });
  await done();
  await page.waitForFunction(
    () => document.querySelectorAll('.pf-tool-panel:not([hidden]) .pf-tile.is-done').length === 6,
  );
  assert.equal(await page.locator('.pf-tool-panel:not([hidden]) .pf-tile.is-done').count(), 6);
  const settle = () =>
    page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const capture = async (name) => {
    await settle();
    await page.screenshot({ path: resolve(output, `${name}.png`) });
  };
  const geometry = async (name, width) => {
    await settle();
    const result = await page.evaluate(() => {
      const rect = (el) => el.getBoundingClientRect();
      const visible = (el) => el.checkVisibility() && rect(el).width > 0 && rect(el).height > 0;
      const tiles = [...document.querySelectorAll('.pf-tool-panel:not([hidden]) .pf-tile-image')]
        .slice(0, 6)
        .map((el) => rect(el).toJSON());
      const controls = [
        ...document.querySelectorAll('button, input:not([type=file]), [role=combobox], summary'),
      ].filter(visible);
      const text = [...document.querySelectorAll('.pf-header *, .pf-workbench *')].filter(
        (el) =>
          visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
      );
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        tiles,
        smallControls: controls
          .filter((el) => rect(el).height < 43.5 || rect(el).width < 43.5)
          .map((el) => el.outerHTML.slice(0, 180)),
        fonts: [...new Set(text.map((el) => parseFloat(getComputedStyle(el).fontSize)))],
        outside: controls
          .filter((el) => rect(el).left < -1 || rect(el).right > innerWidth + 1)
          .map((el) => el.outerHTML.slice(0, 180)),
        radii: [
          ...new Set(controls.map((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))),
        ],
      };
    });
    assert(!result.overflow, `${name}: horizontal overflow`);
    assert.deepEqual(result.outside, [], `${name}: controls leave viewport`);
    for (const tile of result.tiles)
      assert(Math.abs(tile.width - tile.height) < 1, `${name}: square tiles`);
    assert(
      result.tiles.every((r) => Math.abs(r.width - result.tiles[0].width) < 1),
      `${name}: equal tile sizes`,
    );
    if (width < 768) {
      assert.deepEqual(result.smallControls, [], `${name}: touch targets`);
      assert(
        Math.abs(result.tiles[0].top - result.tiles[2].top) < 1 &&
          result.tiles[3].top > result.tiles[2].top,
        `${name}: three columns`,
      );
    }
    assert(
      result.fonts.every((n) => [12, 14, 16, 24, 40].includes(n)),
      `${name}: type scale ${result.fonts}`,
    );
    assert(
      result.radii.every((n) => [0, 4, 6, 12, 999].includes(n)),
      `${name}: control corners ${result.radii}`,
    );
    report.layouts.push(name);
  };
  // Verify contrast of actual semantic tokens, rather than reading image pixels as UI text.
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.pfTheme = theme;
    }, theme);
    const contrast = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const rgb = (token) => {
        const el = document.createElement('span');
        el.style.color = token.startsWith('--') ? css.getPropertyValue(token) : token;
        document.body.append(el);
        const c = getComputedStyle(el)
          .color.match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
        el.remove();
        return c;
      };
      const lum = (rgb) =>
        rgb
          .map((n) => {
            n /= 255;
            return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
          })
          .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
      return [
        ['--pf-ink', '--pf-canvas', 4.5],
        ['--pf-ink-3', '--pf-surface', 4.5],
        ['--pf-on-accent', '--pf-accent', 4.5],
        ['--pf-line', '--pf-surface', 3],
        [
          getComputedStyle(document.querySelector('.pf-switch:not(.is-checked)'), '::before')
            .backgroundColor,
          '--pf-surface',
          3,
        ],
      ].map(([a, b, min]) => {
        const x = lum(rgb(a)),
          y = lum(rgb(b));
        return { a, b, min, ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
      });
    });
    for (const c of contrast) assert(c.ratio >= c.min, `${theme}: ${c.a} on ${c.b}: ${c.ratio}`);
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await geometry(`${theme}-${width}`, width);
      if (width === 390 || width === 1440) await capture(`grid-${theme}-${width}`);
    }
  }
  const tile = page.locator('.pf-tool-panel:not([hidden]) .pf-tile-open').first();
  await tile.focus();
  await tile.press('Enter');
  await page.locator('.pf-tool-panel:not([hidden]) .pf-detail').waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.keyboard.press('ArrowRight');
  assert.match(
    await page.locator('.pf-tool-panel:not([hidden]) .pf-detail-head h2').textContent(),
    /Landscape_2/,
  );
  await page.keyboard.press('Escape');
  await page.locator('.pf-tool-panel:not([hidden]) .pf-grid-pane:visible').waitFor();
  assert(
    await tile.evaluate((el) => el === document.activeElement),
    'focus returns to opened tile',
  );
  await tile.click();
  await page.goBack();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-grid-pane:visible').waitFor();
  await page.goForward();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-detail').waitFor();
  // Use the source's stable scope control so locale copy changes do not weaken the assertion.
  const scope = page.locator('.pf-settings-scope [role=switch]');
  await scope.click();
  const quality = page.locator('.pf-tool-panel:not([hidden]) .pf-panel input[type=number]').first();
  await quality.fill('42');
  await quality.press('Enter');
  assert.equal(await quality.inputValue(), '42');
  assert(await quality.evaluate((el) => el === document.activeElement));
  await quality.fill('13');
  await quality.press('Escape');
  assert.equal(await quality.inputValue(), '42');
  await done();
  for (const [label, view] of [
    ['Original', 'original'],
    ['Side by side', 'sideBySide'],
    ['Result', 'result'],
    ['Split', 'slider'],
  ]) {
    await page.locator('.pf-view-switch').getByRole('button', { name: label, exact: true }).click();
    assert.equal(await page.locator('.pf-preview').getAttribute('data-view'), view);
  }
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  assert.equal(await page.locator('.pf-preview-viewport').getAttribute('data-zoomed'), 'true');
  await page.getByRole('combobox', { name: 'Zoom level' }).click();
  await page.getByRole('option', { name: 'Fit', exact: true }).click();
  await page.getByRole('switch', { name: 'Resize', exact: true }).click();
  await page.getByRole('button', { name: 'Percentage', exact: true }).click();
  await done();
  const resized = await page.evaluate(
    async () =>
      (await import('/src/stores/fileStore.ts')).useFileStore.getState().files[0].outputMeta,
  );
  assert.equal(resized.outputWidth, 400);
  assert.equal(resized.outputHeight, 300);
  const downloadOne = page.waitForEvent('download');
  await page.locator('.pf-download-current').click();
  const single = await downloadOne;
  await single.saveAs(resolve(output, single.suggestedFilename()));
  assert(single.suggestedFilename().endsWith('.jpg'));
  await capture('detail-dark-1440');
  await page.getByRole('button', { name: 'Back to all files' }).click();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-grid-pane:visible').waitFor();
  await page
    .locator('.pf-tool-panel:not([hidden]) .pf-panel [role=radio]')
    .filter({ hasText: 'PNG' })
    .click();
  await done();
  assert(
    await page.locator('.pf-tool-panel:not([hidden]) .pf-panel input[type=range]').isDisabled(),
    'PNG is lossless',
  );
  const settings = await page.evaluate(async () => {
    const { useFileStore } = await import('/src/stores/fileStore.ts');
    const { useSettingsStore } = await import('/src/stores/settingsStore.ts');
    return {
      global: useSettingsStore.getState().settings.outputFormat,
      first: useFileStore.getState().files[0].customSettings,
    };
  });
  assert.equal(settings.global, 'oxipng');
  assert.equal(settings.first.outputFormat, 'mozjpeg');
  assert.equal(settings.first.quality, 42);
  await page.waitForFunction(() =>
    document.querySelector('.pf-export-button')?.textContent.includes('(6)'),
  );
  const batchDownload = page.waitForEvent('download');
  await page.locator('.pf-export-button').click();
  const zip = await batchDownload;
  await zip.saveAs(resolve(output, zip.suggestedFilename()));
  assert(zip.suggestedFilename().endsWith('.zip'));
  // Validate the consumer-facing ZIP manifest and file count in the browser's installed JSZip.
  const zipBytes = await (
    await import('node:fs/promises')
  ).readFile(resolve(output, zip.suggestedFilename()));
  const entries = await page.evaluate(
    async (bytes) => {
      const { default: JSZip } = await import('/node_modules/.vite/deps/jszip.js');
      const zip = await JSZip.loadAsync(new Uint8Array(bytes));
      return {
        names: Object.keys(zip.files),
        manifest: JSON.parse(await zip.file('picforge-manifest.json').async('string')),
      };
    },
    [...zipBytes],
  );
  assert.equal(entries.names.length, 7);
  assert.equal(entries.manifest.files.length, 6);
  await page.setViewportSize({ width: 390, height: 844 });
  const drawer = page.locator('.pf-tool-panel:not([hidden]) .pf-panel-toggle');
  await drawer.click();
  assert(await page.locator('.pf-tool-panel:not([hidden]) .pf-panel-body').isVisible());
  await capture('drawer-dark-390');
  await drawer.press('Escape');
  assert.equal(
    await page.locator('.pf-tool-panel:not([hidden]) .pf-panel-body').isVisible(),
    false,
  );
  await tile.click();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-detail').waitFor();
  await settle();
  assert(
    await page
      .locator('.pf-preview-viewport')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector('.pf-tool-panel:not([hidden]) .pf-panel').getBoundingClientRect()
            .top,
      ),
    'phone fit stage remains above drawer',
  );
  await capture('detail-dark-390');
  await page.goBack();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-grid-pane:visible').waitFor();
  await page.getByRole('button', { name: 'Preferences' }).click();
  const language = page.getByRole('combobox', { name: 'Language' });
  await language.click();
  assert.equal(await page.getByRole('option').count(), 5);
  await page.getByRole('option', { name: '简体中文', exact: true }).click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  await page.keyboard.press('Escape');
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'en']) {
    await page.evaluate(
      async (locale) => (await import('/src/i18n/index.ts')).chooseLanguage(locale),
      locale,
    );
    await geometry(`locale-${locale}-390`, 390);
  }
  await page.getByRole('button', { name: 'Motion Photo', exact: true }).click();
  await page.getByRole('button', { name: 'Live Photo', exact: true }).click();
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  assert.equal(
    await page.locator('.pf-tool-panel:not([hidden]) .pf-tile').count(),
    6,
    'queue survives switching tools',
  );
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File(['routing-only-fixture'], 'routing.HEIC', { type: 'image/heic' }),
    );
    document
      .querySelector('.pf-header')
      .dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
  });
  await page.waitForFunction(
    () => document.querySelector('[data-active-tool]')?.getAttribute('data-active-tool') === 'ios',
  );
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  assert.equal(await page.locator('.pf-tool-panel:not([hidden]) .pf-tile').count(), 6);
  // Synthetic terminal states and a 265-item batch exercise presentation without 265 encodes.
  await page.evaluate(async () => {
    const { useFileStore } = await import('/src/stores/fileStore.ts');
    const { useSettingsStore } = await import('/src/stores/settingsStore.ts');
    const { getSettingsHash } = await import('/src/utils/settingsUtils.ts');
    const base = useFileStore.getState().files[1];
    const files = Array.from({ length: 265 }, (_, i) => ({
      ...base,
      id: `qa-${i}`,
      settingsMode: 'global',
      customSettings: undefined,
      file: new File([base.file], `Landscape_long_shared_name_${i}.png`, { type: 'image/png' }),
      lastProcessedSettingsHash: getSettingsHash(useSettingsStore.getState().settings),
    }));
    files[0] = {
      ...files[0],
      status: 'error',
      errorClass: 'input',
      error: 'Invalid image data',
      result: undefined,
    };
    files[1] = { ...files[1], status: 'cancelled', result: undefined };
    files[2] = { ...files[2], result: { ...base.result, size: base.originalSize * 2 } };
    useFileStore.setState({ files });
  });
  await page.locator('.pf-tool-panel:not([hidden]) .pf-tile.is-failed').waitFor();
  assert.equal(await page.locator('.pf-tool-panel:not([hidden]) .pf-tile').count(), 265);
  assert.equal(await page.locator('.pf-tool-panel:not([hidden]) .pf-tile.is-cancelled').count(), 1);
  assert.equal(
    await page.locator('.pf-tool-panel:not([hidden]) .pf-tile [data-trend=larger]').count(),
    1,
  );
  await geometry('large-batch-390', 390);
  await page
    .locator('.pf-tool-panel:not([hidden]) .pf-grid-scroll')
    .evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.locator('.pf-tool-panel:not([hidden]) .pf-tile').last().scrollIntoViewIfNeeded();
  await capture('large-batch-end-390');
  await page
    .locator('.pf-tool-panel:not([hidden]) .pf-grid-scroll')
    .evaluate((el) => (el.scrollTop = 0));
  await tile.click();
  await page.locator('.pf-tool-panel:not([hidden]) .pf-detail').waitFor();
  await page.locator('.pf-notice button').first().click();
  await page.waitForFunction(() =>
    document.querySelector('.pf-tool-panel:not([hidden]) .pf-tile')?.classList.contains('is-done'),
  );
  // Hold codec initialization so cancellation is deterministic, then release it and retry.
  const cancelPage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    locale: 'en-US',
  });
  cancelPage.on('pageerror', (error) => errors.push(error.message));
  let releaseCodec;
  const codecReady = new Promise((resolve) => {
    releaseCodec = resolve;
  });
  await cancelPage.route('**/*.wasm*', async (route) => {
    await codecReady;
    await route.continue().catch(() => {});
  });
  await cancelPage.goto(origin);
  const fixture = await page.evaluate(async () => {
    const { useFileStore } = await import('/src/stores/fileStore.ts');
    return [...new Uint8Array(await useFileStore.getState().files[0].file.arrayBuffer())];
  });
  await cancelPage
    .getByTestId('add-file-input')
    .setInputFiles({ name: 'cancel.png', mimeType: 'image/png', buffer: Buffer.from(fixture) });
  await cancelPage.locator('.pf-panel-toggle').click();
  await cancelPage.getByRole('button', { name: 'Cancel processing', exact: true }).click();
  await cancelPage.locator('.pf-tile.is-cancelled').waitFor();
  releaseCodec();
  assert(await cancelPage.locator('.pf-export-button').isDisabled());
  await cancelPage.getByRole('button', { name: 'Retry remaining files', exact: true }).click();
  await cancelPage.locator('.pf-tile.is-done').waitFor({ timeout: 60000 });
  await cancelPage.close();
  report.checks.push('actual cancellation during codec initialization and successful retry');
  report.checks.push(
    'four comparison modes, zoom, 50% resize',
    'smart drop routing from the header',
    'phone detail fits above drawer',
  );
  assert.deepEqual(errors, []);
  report.checks.push(
    'actual PNG encode x6',
    'fixed crops and 3-column phone grid',
    'semantic contrast',
    'keyboard and history focus',
    'number drafts',
    'custom/global isolation',
    'PNG lossless',
    'single and ZIP/manifest downloads',
    'drawer and language menu',
    'tool queue retention',
    '265 rows and error/cancel/larger states',
    'retry',
  );
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, ...report }, null, 2));
} finally {
  await browser.close();
}
