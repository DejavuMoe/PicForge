// Shared tool contract. Run against pnpm dev; generated captures stay temporary.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const output =
  process.env.PICFORGE_QA_OUTPUT || (await mkdtemp(resolve(tmpdir(), 'picforge-tools-')));
await mkdir(output, { recursive: true });
console.log(`Artifacts: ${output}`);
const origin = process.env.PICFORGE_UI_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch(
  process.env.PICFORGE_UI_EXECUTABLE ? { executablePath: process.env.PICFORGE_UI_EXECUTABLE } : {},
);
const report = { browser: browser.version(), entries: [], checks: [] };
try {
  const page = await browser.newPage({ locale: 'zh-CN', reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    for (const theme of ['light', 'dark']) {
      const entries = [];
      for (const tool of ['compression', 'android', 'ios']) {
        await page.goto(`${origin}/?tool=${tool}`);
        await page.locator('[data-active-tool] main').waitFor();
        await page.evaluate((theme) => (document.documentElement.dataset.pfTheme = theme), theme);
        await page.screenshot({ path: resolve(output, `entry-${tool}-${theme}-${width}.png`) });
        const entry = await page.evaluate(() => {
          const main = document.querySelector('[data-active-tool] main');
          const footer = main.querySelector('.pf-site-footer');
          const button = main.querySelector('button:not([hidden]), .pf-tool-card-cta');
          const heading = main.querySelector('h2');
          return {
            footer: footer?.getBoundingClientRect().toJSON(),
            button: button?.getBoundingClientRect().toJSON(),
            heading: heading?.getBoundingClientRect().toJSON(),
            font: heading && getComputedStyle(heading).fontSize,
            background: button && getComputedStyle(button).backgroundColor,
            radius: button && getComputedStyle(button).borderRadius,
            overflow: document.documentElement.scrollWidth > innerWidth,
            mainScroll: main.scrollHeight > main.clientHeight + 1,
            height: innerHeight,
          };
        });
        entries.push({ tool, ...entry });
        report.entries.push({ tool, theme, width, ...entry });
      }
      await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
      for (const entry of entries) {
        assert(!entry.overflow && !entry.mainScroll, `${entry.tool}: empty screen overflows`);
        assert(
          entry.footer && entry.footer.bottom <= entry.height + 1,
          `${entry.tool}: footer leaves viewport`,
        );
        for (const key of ['font', 'background', 'radius'])
          assert.equal(entry[key], entries[0][key], `${entry.tool}: shared ${key}`);
        assert(
          Math.abs(entry.button.y - entries[0].button.y) < 1,
          `${entry.tool}: import action moves`,
        );
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 844 });
  for (const locale of ['zh-CN', 'zh-TW', 'ja', 'ko', 'en']) {
    await page.evaluate(
      async (locale) => (await import('/src/i18n/index.ts')).chooseLanguage(locale),
      locale,
    );
    const positions = [];
    for (let index = 0; index < 3; index++) {
      await page.locator('.pf-tool-nav button').nth(index).click();
      const main = page.locator('.pf-tool-panel:not([hidden]) main');
      await main.locator('.pf-import .pf-button').waitFor();
      const bounds = await main.evaluate((el) => ({
        button: el.querySelector('.pf-import .pf-button').getBoundingClientRect().y,
        overflow: el.scrollWidth > el.clientWidth,
        footer: el.querySelector('.pf-site-footer').getBoundingClientRect().bottom,
      }));
      assert(!bounds.overflow && bounds.footer <= 844, `${locale}: entry fits at 320px`);
      positions.push(bounds.button);
    }
    assert(
      Math.max(...positions) - Math.min(...positions) < 1,
      `${locale}: switching tools moves the import action`,
    );
  }
  report.checks.push('five locales at 320px keep import actions and footer aligned');
  // Exercise the media tools through their real import/start/download controls.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/?tool=android`);
  await page.evaluate(async () => (await import('/src/i18n/index.ts')).chooseLanguage('en'));
  const active = () => page.locator('.pf-tool-panel:not([hidden])');
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  const download = async (label, filename) => {
    const waiting = page.waitForEvent('download');
    await active().getByRole('button', { name: label, exact: true }).click();
    await (await waiting).saveAs(resolve(output, filename));
    return readFile(resolve(output, filename));
  };
  const capture = async (name) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await page.screenshot({ path: resolve(output, `${name}.png`) });
  };
  const checkPlayer = async (tool, width) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await capture(`result-${tool}-${width}`);
    await page
      .waitForFunction(
        (allowFallback) => {
          const player = document.querySelector('.pf-tool-panel:not([hidden]) .pf-video-player');
          const video = player?.querySelector('video');
          if (!video?.videoWidth) {
            const still = document.querySelector(
              '.pf-tool-panel:not([hidden]) .pf-still-fallback img',
            );
            return allowFallback && still?.complete && still.naturalWidth > 0;
          }
          const rect = video.getBoundingClientRect();
          const dock = player.querySelector('.pf-video-controls').getBoundingClientRect();
          return (
            rect.width > 0 &&
            Math.abs(rect.left - dock.left) < 1 &&
            Math.abs(rect.right - dock.right) < 1 &&
            Math.abs(rect.bottom - dock.top) < 1
          );
        },
        tool === 'android',
        { timeout: 15000 },
      )
      .catch(async (error) => {
        console.error(
          tool,
          width,
          await active()
            .locator('.pf-motion-output')
            .evaluate((el) => ({
              frames: [
                ...el.querySelectorAll('video, .pf-video-controls, .pf-motion-media-frame'),
              ].map((node) => ({
                tag: node.className || node.tagName,
                rect: node.getBoundingClientRect().toJSON(),
                width: node.videoWidth,
                height: node.videoHeight,
                error: node.error?.message,
              })),
            })),
        );
        throw error;
      });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await capture(`result-${tool}-${width}`);
  };
  for (const tool of ['android', 'ios']) {
    if (tool === 'ios') await page.getByRole('button', { name: 'Live Photo', exact: true }).click();
    await active()
      .locator('input[type=file]')
      .setInputFiles(
        tool === 'android'
          ? resolve('sample/android/1450.jpg')
          : [resolve('sample/ios/IMG_1539.HEIC'), resolve('sample/ios/IMG_1539.MOV')],
      );
    await active().locator('.pf-tile').waitFor();
    assert.equal(await active().locator('.pf-tile').count(), 1, 'iOS halves pair into one item');
    await capture(`batch-${tool}-1440`);
    await active()
      .getByRole('button', {
        name: tool === 'android' ? 'Extract pending files' : 'Process batch',
        exact: true,
      })
      .click();
    if (tool === 'ios') {
      await active().getByRole('button', { name: 'Cancel processing', exact: true }).click();
      await active().locator('.pf-tile.is-cancelled').waitFor();
      await active().getByRole('button', { name: 'Process batch', exact: true }).click();
    }
    await active().locator('.pf-tile.is-done').waitFor({ timeout: 180000 });
    if (tool === 'android')
      assert(
        !requests.some((url) => /\/wasm\/(ffmpeg-|heif-)/.test(url)),
        'Android loads no Apple engines',
      );
    const tile = active().locator('.pf-tile-open');
    await tile.click();
    await active().locator('.pf-detail').waitFor();
    await page.goBack();
    await active().locator('.pf-grid-pane:visible').waitFor();
    assert(await tile.evaluate((el) => el === document.activeElement), 'media Back restores focus');
    await page.goForward();
    await active().locator('.pf-detail').waitFor();
    const image = await download('Download JPG', `${tool}.jpg`);
    const video = await download('Download MP4', `${tool}.mp4`);
    assert(image.length > 0 && video.length > 0);
    if (tool === 'android')
      assert.deepEqual(
        Buffer.concat([image, video]),
        await readFile(resolve('sample/android/1450.jpg')),
        'Android original bytes reconstruct exactly',
      );
    for (const width of [1440, 768, 390, 320]) await checkPlayer(tool, width);
    await active().locator('.pf-panel-toggle').click();
    await capture(`settings-${tool}-320`);
    await active().locator('.pf-panel-toggle').press('Escape');
    assert(!(await active().locator('.pf-panel-body').isVisible()));
    await page.setViewportSize({ width: 1440, height: 900 });
    const zip = await download('Download results', `${tool}.zip`);
    const zipped = await page.evaluate(async (base64) => {
      const { default: JSZip } = await import('/node_modules/.vite/deps/jszip.js');
      const zip = await JSZip.loadAsync(
        await (await fetch('data:application/zip;base64,' + base64)).arrayBuffer(),
      );
      const manifest = JSON.parse(await zip.file('picforge-manifest.json').async('string'));
      const directory = manifest.items[0].directory;
      const names = Object.keys(zip.files).filter(
        (name) => name.startsWith(directory + '/') && !zip.files[name].dir,
      );
      return {
        manifest,
        files: await Promise.all(
          names.map(async (name) => ({
            name,
            hash: [
              ...new Uint8Array(
                await crypto.subtle.digest('SHA-256', await zip.file(name).async('arraybuffer')),
              ),
            ]
              .map((byte) => byte.toString(16).padStart(2, '0'))
              .join(''),
          })),
        ),
      };
    }, zip.toString('base64'));
    assert.equal(zipped.manifest.tool, tool);
    assert.equal(zipped.files.length, 2);
    assert.equal(
      zipped.files.find((file) => file.name.endsWith('.jpg')).hash,
      createHash('sha256').update(image).digest('hex'),
    );
    assert.equal(
      zipped.files.find((file) => file.name.endsWith('.mp4')).hash,
      createHash('sha256').update(video).digest('hex'),
    );
    const hasVideo = (await active().locator('video').count()) > 0;
    if (hasVideo) await active().locator('.pf-video-play').click();
    await page.getByRole('button', { name: 'Compress', exact: true }).click();
    assert.equal(
      await page.locator('.pf-tool-panel[hidden] video').count(),
      0,
      'leaving media detail releases playback',
    );
    await page.goBack();
    await active().locator('.pf-detail').waitFor();
    if (hasVideo)
      assert(
        await active()
          .locator('video')
          .evaluate((el) => el.paused),
        'returning does not autoplay',
      );
    await page.keyboard.press('Escape');
    await active().locator('.pf-grid-pane:visible').waitFor();
  }
  report.checks.push(
    'real Android extraction and iOS pair conversion, per-file and ZIP byte equality',
    'media history/focus, four player widths, mobile drawer, tool switching and playback cleanup',
  );
  assert.deepEqual(errors, []);
  report.checks.push('identical import action geometry, title scale and footer across three tools');
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      { output, browser: report.browser, entries: report.entries.length, checks: report.checks },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
