import { apng, variableFrames } from './animation/fixtures.mjs';
import { decodePngSamples, encodePng, pngChunk, pngChunkTypes } from './png-fixtures.mjs';
import { srgbIccProfile } from './icc-fixtures.mjs';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';

const engine = process.env.PICFORGE_BROWSER || 'chromium';
const output =
  process.env.PICFORGE_QA_OUTPUT || (await mkdtemp(resolve(tmpdir(), 'picforge-browser-')));
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  [
    'packages/app/node_modules/vite/bin/vite.js',
    'preview',
    'packages/app',
    '--port',
    '4187',
    '--strictPort',
  ],
  { stdio: 'pipe' },
);
let browser;
try {
  await new Promise((resolveReady, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview server did not start')), 10000);
    server.stdout.on('data', (data) => {
      if (data.toString().includes('4187')) {
        clearTimeout(timeout);
        resolveReady();
      }
    });
    server.once('error', reject);
    server.once('exit', () => reject(new Error('Preview server exited')));
  });
  browser = await { chromium, firefox, webkit }[engine].launch({
    headless: true,
    ...(process.env.PICFORGE_BROWSER_EXECUTABLE
      ? { executablePath: process.env.PICFORGE_BROWSER_EXECUTABLE }
      : {}),
  });
  // A stale/mispackaged codec must fail before any imported bytes reach its parser.
  for (const [heifVersion, de265Version] of [
    ['1.23.2', 0x01010100],
    ['1.23.4', 0x01000f00],
  ]) {
    const gateContext = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US' });
    await gateContext.route('**/wasm/heif-1.23.4-de265-1.1.1/libheif.mjs', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `export default async () => ({
        heif_get_version: () => '${heifVersion}',
        _de265_get_version_number: () => ${de265Version},
        HeifDecoder: class { constructor() { throw new Error('UNEXPECTED_PARSE'); } }
      });`,
      }),
    );
    const gatePage = await gateContext.newPage();
    await gatePage.goto('http://127.0.0.1:4187/?tool=ios&lng=en');
    await gatePage.locator('input[type=file]').setInputFiles({
      name: 'version-gate.heic',
      mimeType: 'image/heic',
      buffer: Buffer.from([0, 0, 0, 0]),
    });
    await gatePage.getByRole('button', { name: 'Process batch', exact: true }).click();
    const english = JSON.parse(await readFile('packages/app/src/i18n/locales/en.json', 'utf8'));
    await gatePage.getByText(english.motion.errors.engineFailed, { exact: true }).first().waitFor();
    assert.equal(await gatePage.getByText('UNEXPECTED_PARSE', { exact: true }).count(), 0);
    await gateContext.close();
  }
  console.log('PASS: stale HEIF runtime rejected before parsing');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: 'en-US',
  });
  const page = await context.newPage();
  const errors = [];
  const requests = [];

  page.on('console', (message) => {
    if (message.type() === 'error') console.log('BROWSER ERROR', message.text());
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.error(error);
  });
  page.on('request', (request) => requests.push(request.url()));
  if (engine === 'chromium') {
    await page.goto('http://127.0.0.1:4187/manifest.webmanifest');
    await page.evaluate(async () => {
      const cache = await caches.open('picforge-v0.17.0-runtime');
      await cache.put('/wasm/heif-1.23.2/libheif-bundle.mjs', new Response('obsolete'));
      // An older release: its current-version engine entry must move to the engine
      // cache, its app shell must survive one update, obsolete engines must go.
      const older = await caches.open('picforge-v0.0.1-runtime');
      await older.put('/wasm/ffmpeg-0.12.10/migration-probe.txt', new Response('engine'));
      const oldShell = await caches.open('picforge-v0.0.1-app-shell');
      await oldShell.put('/assets/previous-release-chunk.js', new Response('previous'));
      // Fixed URLs of an old shell must never shadow this version's files.
      await oldShell.put('/wasm/mozjpeg_enc.wasm', new Response('stale codec'));
      await oldShell.put('/index.html', new Response('stale page'));
      await (
        await caches.open('picforge-engine-heif-1.23.2')
      ).put('/wasm/heif-1.23.2/libheif.wasm', new Response('obsolete'));
    });
  }
  await page.goto('http://127.0.0.1:4187');
  await page.locator('.pf-brand-mark').waitFor();
  if (engine === 'chromium') {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(
      async () => !(await caches.keys()).includes('picforge-v0.17.0-runtime'),
    );
    assert.equal(
      await page.evaluate(
        async () => !!(await caches.match('/wasm/heif-1.23.2/libheif-bundle.mjs')),
      ),
      false,
    );
    const cachePolicy = await page.evaluate(async () => ({
      keys: await caches.keys(),
      migrated: await (
        await (
          await caches.open('picforge-engine-ffmpeg-0.12.10')
        ).match('/wasm/ffmpeg-0.12.10/migration-probe.txt')
      )?.text(),
      previousShell: !!(await caches.match('/assets/previous-release-chunk.js')),
      staleFixed: (await (await caches.open('picforge-v0.0.1-app-shell')).keys()).map(
        (request) => new URL(request.url).pathname,
      ),
      codecBytes: (await (await fetch('/wasm/mozjpeg_enc.wasm')).arrayBuffer()).byteLength,
      waiting: !!(await navigator.serviceWorker.getRegistration())?.waiting,
    }));
    assert.equal(cachePolicy.migrated, 'engine', 'Cached engines survive an app update');
    assert(!cachePolicy.keys.includes('picforge-v0.0.1-runtime'));
    assert(!cachePolicy.keys.includes('picforge-engine-heif-1.23.2'), 'Obsolete engine evicted');
    assert(cachePolicy.previousShell, 'Previous app shell kept for tabs still running it');
    assert.deepEqual(cachePolicy.staleFixed, ['/assets/previous-release-chunk.js']);
    assert(cachePolicy.codecBytes > 1000, 'Codec WASM comes from this version, not an old shell');
    assert(!cachePolicy.waiting);
    console.log('PASS: previous HEIF cache evicted; engine caches and previous shell retained');
  }
  // The production CSP must stop network egress to other origins.
  const blocked = await page.evaluate(async () => {
    const policy = document
      .querySelector('meta[http-equiv="Content-Security-Policy"]')
      ?.getAttribute('content');
    const violations = [];
    const listener = (event) => violations.push(event.effectiveDirective);
    document.addEventListener('securitypolicyviolation', listener);
    await fetch('https://example.invalid/upload', { method: 'POST', body: 'x' }).catch(() => {});
    const image = new Image();
    image.src = 'https://example.invalid/pixel.png';
    await image.decode().catch(() => {});
    navigator.sendBeacon?.('https://example.invalid/beacon', 'x');
    await new Promise((resolve) => setTimeout(resolve, 200));
    document.removeEventListener('securitypolicyviolation', listener);
    return { policy, violations };
  });
  assert.match(blocked.policy ?? '', /connect-src 'self'/);
  assert(blocked.violations.includes('connect-src'), 'CSP blocks cross-origin fetch');
  assert(blocked.violations.includes('img-src'), 'CSP blocks cross-origin images');
  console.log('PASS: production CSP blocks cross-origin requests');
  const brand = await page.evaluate(async () => {
    const content = (selector) => document.querySelector(selector)?.getAttribute('content');
    const localPath = (value) => {
      const url = new URL(value, location.href);
      return url.pathname + url.search;
    };
    const og = content('meta[property="og:image"]');
    const twitter = content('meta[name="twitter:image"]');
    // The header mark is an inline SVG; an <img> mark is also decoded and listed.
    const mark = document.querySelector('.pf-brand-mark');
    if (!mark) throw new Error('Header brand mark missing');
    const markSource = mark instanceof HTMLImageElement ? mark.src : 'data:inline';
    if (mark instanceof HTMLImageElement) await mark.decode();
    const manifest = await (
      await fetch(document.querySelector('link[rel="manifest"]').href)
    ).json();
    const paths = [
      ...new Set([
        ...[...document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]')].map(
          (link) => localPath(link.href),
        ),
        ...manifest.icons.map((icon) => icon.src),
        ...(markSource.startsWith('data:') ? [] : [localPath(markSource)]),
        localPath(og),
        localPath(twitter),
      ]),
    ];
    const sizes = {};
    let maskableRadius = 0;
    let opaqueMaskable = true;
    for (const path of paths) {
      const image = new Image();
      image.src = path;
      await image.decode().catch(() => {
        throw new Error(`Cannot decode brand asset: ${path}`);
      });
      sizes[path.split('?')[0]] = [image.naturalWidth, image.naturalHeight];
      if (path === '/pwa-maskable-512.png') {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, 512, 512).data;
        for (let i = 0; i < data.length; i += 4) {
          opaqueMaskable &&= data[i + 3] === 255;
          if (
            Math.abs(data[i] - 23) + Math.abs(data[i + 1] - 23) + Math.abs(data[i + 2] - 20) >
            15
          ) {
            const pixel = i / 4;
            maskableRadius = Math.max(
              maskableRadius,
              Math.hypot((pixel % 512) + 0.5 - 256, Math.floor(pixel / 512) + 0.5 - 256) / 512,
            );
          }
        }
      }
    }
    return {
      paths,
      sizes,
      og,
      twitter,
      manifest,
      maskableRadius,
      opaqueMaskable,
      markSize:
        mark instanceof HTMLImageElement
          ? [mark.naturalWidth, mark.naturalHeight]
          : [mark.viewBox.baseVal.width, mark.viewBox.baseVal.height],
      ogSize: [
        Number(content('meta[property="og:image:width"]')),
        Number(content('meta[property="og:image:height"]')),
      ],
      ogType: content('meta[property="og:image:type"]'),
      card: content('meta[name="twitter:card"]'),
    };
  });
  assert.equal(brand.og, 'https://picforge.de/og-image.png');
  assert.equal(brand.twitter, 'https://picforge.de/twitter-card.png');
  assert.equal(brand.ogType, 'image/png');
  assert.equal(brand.card, 'summary_large_image');
  assert.deepEqual(brand.markSize, [64, 64]);
  assert.deepEqual(brand.ogSize, [1200, 630]);
  assert.deepEqual(brand.sizes['/og-image.png'], brand.ogSize);
  assert.deepEqual(brand.sizes['/twitter-card.png'], [1200, 600]);
  assert.deepEqual(brand.sizes['/apple-touch-icon.png'], [180, 180]);
  assert.deepEqual(brand.sizes['/favicon-32.png'], [32, 32]);
  assert(
    brand.opaqueMaskable && brand.maskableRadius < 0.4,
    'maskable mark stays inside the safe circle',
  );
  for (const icon of brand.manifest.icons) {
    if (icon.sizes !== 'any')
      assert.deepEqual(brand.sizes[icon.src], icon.sizes.split('x').map(Number));
  }
  await writeFile(resolve(output, 'brand-assets.json'), JSON.stringify(brand, null, 2));
  const panel = page.locator('.pf-tool-panel:not([hidden])');
  // Tools switch through history like the app's own navigation, keeping every queue.
  const openTool = async (name) => {
    const tools = {
      'Image compression': 'compression',
      'Android Motion Photos': 'android',
      'iOS Live Photos': 'ios',
    };
    await page.evaluate((tool) => {
      history.pushState(null, '', `?tool=${tool}`);
      dispatchEvent(new PopStateEvent('popstate'));
    }, tools[name]);
    await page.locator(`[data-active-tool="${tools[name]}"]`).waitFor();
  };
  /** Opens an item in the shared detail; `index` -1 is the newest. */
  const openItem = async (index = 0) => {
    const cards = panel.locator('.pf-tile-open');
    await (index < 0 ? cards.last() : cards.nth(index)).click();
    await panel.locator('.pf-detail').waitFor();
  };
  const closeItem = async () => {
    await page.keyboard.press('Escape');
    await panel.locator('.pf-detail').waitFor({ state: 'detached' });
  };
  const waitDone = () =>
    page.waitForFunction(
      () => {
        const root = document.querySelector('.pf-tool-panel:not([hidden])');
        const error = root.querySelector('[role=alert]');
        if (error) throw new Error(error.textContent);
        // Finished: no run in progress and every card has its result.
        const cards = root.querySelectorAll('.pf-tile');
        return cards.length > 0 && [...cards].every((card) => card.classList.contains('is-done'));
      },
      null,
      { timeout: 300000 },
    );
  // Downloads live in the active tool's detail and panel.
  const download = async (name, filename) => {
    const waiting = page.waitForEvent('download');
    await panel.getByRole('button', { name }).click();
    await (await waiting).saveAs(resolve(output, filename));
  };
  let sampleAndroid = process.env.PICFORGE_SAMPLE_ANDROID;
  let sampleIosHeic = process.env.PICFORGE_SAMPLE_IOS_HEIC;
  let sampleIosMov = process.env.PICFORGE_SAMPLE_IOS_MOV;
  const syntheticMedia = process.env.PICFORGE_SYNTHETIC_MEDIA === '1';
  // Always exercise the production compressor/PWA, even without private media fixtures.
  const synthetic = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#336699';
    ctx.fillRect(0, 0, 320, 240);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const staticFile = {
    name: 'baseline.png',
    mimeType: 'image/png',
    buffer: Buffer.from(synthetic, 'base64'),
  };
  const checkEncoders = () =>
    page.evaluate(async () => {
      const modules = await (await fetch('/precache.json')).json();
      const workerURL = modules.find((path) => /\/imageWorker-.*\.js$/.test(path));
      if (!workerURL) throw new Error('Missing encoder worker');
      const results = [];
      for (const [format, mime] of Object.entries({
        mozjpeg: 'image/jpeg',
        webp: 'image/webp',
        oxipng: 'image/png',
        avif: 'image/avif',
      })) {
        const width = 32,
          height = 24;
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < pixels.length; i += 4)
          pixels.set([i % 251, (i / 4) % 239, 127, 255], i);
        const buffer = await new Promise((resolve, reject) => {
          const worker = new Worker(workerURL, { type: 'module' });
          const finish = () => {
            clearTimeout(timer);
            worker.terminate();
          };
          const timer = setTimeout(() => {
            finish();
            reject(new Error(`${format} timed out`));
          }, 30000);
          worker.onerror = (error) => {
            finish();
            reject(new Error(error.message));
          };
          worker.onmessage = ({ data }) => {
            if (data.type === 'progress') return;
            finish();
            if (data.type === 'error') reject(new Error(data.payload.error));
            else resolve(data.payload.resultBuffer);
          };
          worker.postMessage(
            {
              type: 'task',
              payload: {
                id: format,
                pixelBuffer: pixels.buffer,
                width,
                height,
                originalSize: pixels.byteLength,
                settings: { outputFormat: format, quality: 75 },
              },
            },
            [pixels.buffer],
          );
        });
        const bitmap = await createImageBitmap(new Blob([buffer], { type: mime }));
        const dimensions = [bitmap.width, bitmap.height];
        bitmap.close();
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))]
          .map((x) => x.toString(16).padStart(2, '0'))
          .join('');
        results.push({ format, dimensions, bytes: buffer.byteLength, digest });
      }
      return results;
    });
  const encoded = await checkEncoders();
  for (const result of encoded) {
    assert(result.bytes > 0);
    assert.deepEqual(result.dimensions, [32, 24]);
  }
  await writeFile(resolve(output, 'static-codecs.json'), JSON.stringify(encoded, null, 2));
  const compressStatic = async () => {
    await openTool('Image compression');
    await panel.getByTestId('add-file-input').setInputFiles(staticFile);
    await openItem(-1);
    const button = page.getByRole('button', {
      name: 'Download this image',
      exact: true,
    });
    await page.waitForFunction(
      () => {
        const button = document.querySelector('.pf-tool-panel:not([hidden]) .pf-download-current');
        return button && !button.disabled;
      },
      null,
      { timeout: 60000 },
    );
    const waiting = page.waitForEvent('download');
    await button.click();
    await (await waiting).saveAs(resolve(output, 'static.jpg'));
    await closeItem();
    const bytes = await readFile(resolve(output, 'static.jpg'));
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.deepEqual(
      await page.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${base64}`;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, bytes.toString('base64')),
      [320, 240],
    );
  };
  await compressStatic();
  await page.screenshot({ path: resolve(output, 'static-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: resolve(output, 'static-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });
  if (engine === 'chromium') {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.reload();
    const offlineAssets = await page.evaluate(
      async (paths) =>
        Promise.all(
          paths.map(async (path) => {
            const response = await fetch(path);
            return { path, ok: response.ok, bytes: (await response.arrayBuffer()).byteLength };
          }),
        ),
      brand.paths,
    );
    assert(
      offlineAssets.every((asset) => asset.ok && asset.bytes > 0),
      'brand assets remain available offline',
    );
    await compressStatic();
    assert.deepEqual(
      await checkEncoders(),
      encoded,
      'All four encoders preserve their bytes offline',
    );
    await context.setOffline(false);
    console.log(
      'PASS: production static compression, download dimensions, mobile width, offline reload/re-encode',
    );
  } else {
    console.log('PASS: production static compression, download dimensions, mobile width');
  }
  assert.deepEqual(errors, []);
  // Opaque PNG → PNG without resizing optimises the original image data: 16-bit samples
  // survive exactly (an 8-bit Canvas round trip would not) and no metadata is exported.
  const pngPage = await context.newPage();
  pngPage.on('pageerror', (error) => errors.push(error.message));
  const pngSamples = [
    0x1234, 0xfedc, 0x0102, 0x8001, 0x7ffe, 0x00ff, 0xabcd, 0x1111, 0x2222, 0x0001, 0xffff, 0x8000,
  ];
  const pngSource = encodePng(2, 2, 2, 16, pngSamples, [
    pngChunk('tEXt', Buffer.from('Author\0private', 'latin1')),
    pngChunk('tIME', Buffer.alloc(7)),
  ]);
  await pngPage.goto('http://127.0.0.1:4187/?tool=compression');
  // The settings panel exists only once the queue has a file.
  await pngPage
    .getByTestId('add-file-input')
    .setInputFiles({ name: 'deep.png', mimeType: 'image/png', buffer: pngSource });
  await pngPage
    .locator('.pf-tool-panel:not([hidden]) .pf-panel [role=radio]')
    .filter({ hasText: 'PNG' })
    .click();
  await pngPage.getByText('1 / 1 completed', { exact: true }).waitFor();
  const pngDownload = pngPage.waitForEvent('download');
  await pngPage.locator('.pf-download-current').click();
  await (await pngDownload).saveAs(resolve(output, 'passthrough.png'));
  const pngOutput = await readFile(resolve(output, 'passthrough.png'));
  assert.deepEqual(pngChunkTypes(pngOutput), ['IHDR', 'IDAT', 'IEND'], 'No metadata chunks');
  const deep = decodePngSamples(pngOutput);
  assert.equal(deep.depth, 16, 'PNG export keeps 16-bit samples');
  assert.deepEqual(deep.samples, pngSamples, 'PNG export keeps exact samples');
  await pngPage.close();
  console.log('PASS: opaque PNG passthrough keeps exact 16-bit samples and strips metadata');
  // Exercise the production controller/worker/download path, including recovery
  // from a static-output setting. Separate page keeps Android lazy-load evidence scoped.
  const animationPage = await context.newPage();
  animationPage.on('pageerror', (error) => errors.push(error.message));
  const animationFile = {
    name: 'animation.apng',
    mimeType: 'image/apng',
    buffer: apng({ width: 320, height: 240, frames: variableFrames }),
  };
  await animationPage.goto('http://127.0.0.1:4187/?tool=compression');
  await animationPage.getByTestId('add-file-input').setInputFiles(animationFile);
  await animationPage
    .getByText(
      'Select WebP to preserve this animation. Other output formats are not supported for animations.',
      { exact: true },
    )
    .waitFor();
  assert(!(await animationPage.locator('.pf-download-current').isEnabled()));
  const chooseWebp = async () => {
    await animationPage
      .getByRole('radiogroup', { name: 'Format', exact: true })
      .getByRole('radio', { name: 'WebP', exact: true })
      .click();
  };
  const downloadAnimation = async (name) => {
    await animationPage.getByText('1 / 1 completed', { exact: true }).waitFor();
    const waiting = animationPage.waitForEvent('download');
    await animationPage.locator('.pf-download-current').click();
    const path = resolve(output, name);
    await (await waiting).saveAs(path);
    return readFile(path);
  };
  await chooseWebp();
  const animated = await downloadAnimation('animation.webp');
  const durations = [];
  for (let p = 12; p < animated.length;) {
    const size = animated.readUInt32LE(p + 4);
    if (animated.toString('ascii', p, p + 4) === 'ANMF')
      durations.push(animated.readUIntLE(p + 20, 3));
    p += 8 + size + (size & 1);
  }
  assert.deepEqual(durations, [70, 130, 240]);
  assert.equal(await animationPage.locator('vite-error-overlay').count(), 0);
  await animationPage.screenshot({ path: resolve(output, 'animation-desktop.png') });
  await animationPage
    .getByTestId('add-file-input')
    .setInputFiles({ ...animationFile, name: 'animation-copy.apng' });
  await animationPage.getByText('2 / 2 completed', { exact: true }).waitFor();
  await animationPage.setViewportSize({ width: 390, height: 844 });
  assert(await animationPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await animationPage.screenshot({ path: resolve(output, 'animation-mobile.png'), fullPage: true });
  const [animationZipDownload] = await Promise.all([
    animationPage.waitForEvent('download'),
    animationPage.getByRole('button', { name: 'Download results', exact: true }).click(),
  ]);
  const animationZipPath = resolve(output, 'animation-mobile.zip');
  await animationZipDownload.saveAs(animationZipPath);
  const animationZip = await createRequire(
    new URL('../packages/app/package.json', import.meta.url),
  )('jszip').loadAsync(await readFile(animationZipPath));
  assert.deepEqual(await animationZip.file('animation.webp').async('nodebuffer'), animated);
  await animationPage.setViewportSize({ width: 1440, height: 1000 });
  if (engine === 'chromium') {
    await animationPage.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await animationPage.waitForFunction(
      async () => !!(await caches.match('/wasm/ffmpeg-0.12.10/ffmpeg-core.wasm')),
    );
    await context.setOffline(true);
    await animationPage.reload();
    await chooseWebp();
    await animationPage.getByTestId('add-file-input').setInputFiles(animationFile);
    assert.deepEqual(await downloadAnimation('animation-offline.webp'), animated);
    await context.setOffline(false);
  }
  await animationPage.close();
  console.log(
    'PASS: animated WebP production conversion, format correction, timing, download, mobile and cached offline conversion',
  );
  await openTool('Image compression');
  if (syntheticMedia) {
    // Generate test signals, never use private camera media.
    const png = resolve(output, 'synthetic.png');
    sampleIosHeic = resolve(output, 'synthetic.heic');
    sampleIosMov = resolve(output, 'synthetic.mov');
    sampleAndroid = resolve(output, 'synthetic-motion.jpg');
    const mp4 = resolve(output, 'synthetic.mp4');
    await writeFile(png, staticFile.buffer);
    execFileSync('heif-enc', ['-q', '80', png, '-o', sampleIosHeic], { stdio: 'pipe' });
    execFileSync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x240:rate=10:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-c:v',
      'libx265',
      '-x265-params',
      'pools=1:frame-threads=1:log-level=error',
      '-tag:v',
      'hvc1',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'pcm_s16le',
      '-shortest',
      sampleIosMov,
    ]);
    execFileSync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-i',
      sampleIosMov,
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      mp4,
    ]);
    await writeFile(
      sampleAndroid,
      Buffer.concat([await readFile(resolve(output, 'static.jpg')), await readFile(mp4)]),
    );
  }
  if (
    !sampleAndroid ||
    !sampleIosHeic ||
    !sampleIosMov ||
    !existsSync(sampleAndroid) ||
    !existsSync(sampleIosHeic) ||
    !existsSync(sampleIosMov)
  ) {
    console.log('Sample fixtures omitted; skipping browser sample regression checks.');
    await browser.close();
    server.kill();
    process.exit(0);
  }
  await openTool('Android Motion Photos');
  await panel.locator('input[type=file]').setInputFiles(sampleAndroid);
  await panel.getByRole('button', { name: 'Extract pending files', exact: true }).click();
  await waitDone();
  await openItem();
  await download(/^Download JPG/, 'android.jpg');
  await download(/^Download MP4/, 'android.mp4');
  await closeItem();
  assert.deepEqual(
    Buffer.concat([
      await readFile(resolve(output, 'android.jpg')),
      await readFile(resolve(output, 'android.mp4')),
    ]),
    await readFile(sampleAndroid),
  );
  assert(
    !requests.some((url) => /\/wasm\/(?:ffmpeg-|heif-)/.test(url)),
    'Android must not load Apple engines',
  );
  await openTool('iOS Live Photos');
  const originals = [sampleIosHeic, sampleIosMov];
  await panel.locator('input[type=file]').setInputFiles(originals);
  await panel.getByRole('button', { name: 'Process batch', exact: true }).click();
  await panel.getByRole('button', { name: 'Cancel processing', exact: true }).click();
  await panel.locator('.pf-tile.is-cancelled').waitFor();
  const started = Date.now();
  await panel.getByRole('button', { name: 'Process batch', exact: true }).click();
  await waitDone();
  console.log(`${engine}: iOS pair ${Date.now() - started} ms`);
  await openItem();
  await download(/^Download JPG/, 'ios.jpg');
  await download(/^Download MP4/, 'ios.mp4');
  await closeItem();
  await download('Download results', 'ios.zip');
  const require = createRequire(new URL('../packages/app/package.json', import.meta.url));
  const zip = await require('jszip').loadAsync(await readFile(resolve(output, 'ios.zip')));
  assert(zip.file('picforge-manifest.json'));
  const iosBase = sampleIosHeic.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  for (const extension of ['jpg', 'mp4']) {
    const member = zip.file(`001-${iosBase}/${iosBase}.${extension}`);
    assert(member);
    assert.deepEqual(
      await member.async('nodebuffer'),
      await readFile(resolve(output, `ios.${extension}`)),
    );
  }
  await page.waitForFunction(() => {
    const root = document.querySelector('.pf-tool-panel:not([hidden])');
    return (
      root.querySelector('.pf-motion-preview-note') || root.querySelector('video')?.readyState >= 1
    );
  });
  if (await panel.locator('.pf-motion-preview-note').count()) {
    assert.notEqual(engine, 'chromium', 'Chromium sample preview must play');
    console.log('Native preview unsupported; static fallback and downloads available');
  } else {
    await panel.locator('video').evaluate(async (video) => {
      await video.play();
      video.pause();
    });
  }
  const probe = (path, extra = []) =>
    JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', ...extra, '-show_streams', '-of', 'json', path], {
        encoding: 'utf8',
      }),
    );
  const video = probe(resolve(output, 'ios.mp4')).streams;
  const primary = video.find((stream) => stream.codec_type === 'video');
  const sourcePrimary = probe(originals[1]).streams.find((stream) => stream.codec_type === 'video');
  // Derive the expected display geometry from this input, not a previous private
  // sample. Recent native ffprobe exposes QuickTime clap as Frame Cropping.
  const crop = sourcePrimary.side_data_list?.find(
    (side) => side.side_data_type === 'Frame Cropping',
  );
  let expectedWidth = sourcePrimary.width - (crop?.crop_left ?? 0) - (crop?.crop_right ?? 0);
  let expectedHeight = sourcePrimary.height - (crop?.crop_top ?? 0) - (crop?.crop_bottom ?? 0);
  const rotation =
    sourcePrimary.side_data_list?.find((side) => side.rotation !== undefined)?.rotation ?? 0;
  assert.equal(Math.abs(rotation) % 90, 0, 'Qualification fixture uses a right-angle rotation');
  if (Math.abs(rotation) % 180 === 90)
    [expectedWidth, expectedHeight] = [expectedHeight, expectedWidth];
  const scale = Math.min(1, 1920 / expectedWidth, 1920 / expectedHeight);
  expectedWidth = Math.floor(Math.round(expectedWidth * scale) / 2) * 2;
  expectedHeight = Math.floor(Math.round(expectedHeight * scale) / 2) * 2;
  assert.equal(primary.codec_name, 'h264');
  assert.equal(primary.width, expectedWidth, 'Source crop/rotation/resize width');
  assert.equal(primary.height, expectedHeight, 'Source crop/rotation/resize height');
  assert(!primary.side_data_list?.some((side) => side.rotation));
  // Colour tags of the source video must survive the H.264 conversion.
  for (const key of ['color_primaries', 'color_transfer', 'color_space']) {
    if (sourcePrimary[key] && sourcePrimary[key] !== 'unknown')
      assert.equal(primary[key], sourcePrimary[key], `Video ${key}`);
  }
  assert.equal(video.find((stream) => stream.codec_type === 'audio').codec_name, 'aac');
  const pts = (path) =>
    JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'packet=pts_time',
          '-of',
          'json',
          path,
        ],
        { encoding: 'utf8' },
      ),
    )
      .packets.map((packet) => Number(packet.pts_time))
      .sort((a, b) => a - b);
  const sourcePts = pts(originals[1]);
  assert.equal(primary.nb_frames, String(sourcePts.length), 'Every source frame is retained');
  assert.deepEqual(pts(resolve(output, 'ios.mp4')), sourcePts);
  const finalInterval = sourcePts.length > 1 ? sourcePts.at(-1) - sourcePts.at(-2) : 1 / 30;
  assert(
    Math.abs(Number(primary.duration) - Number(sourcePrimary.duration)) < finalInterval + 1 / 600,
    'VFR duration within one final-frame interval',
  );
  const still = probe(resolve(output, 'ios.jpg')).streams[0];
  const expectedStill = syntheticMedia
    ? [320, 240]
    : execFileSync('magick', ['identify', '-format', '%w %h', `${originals[0]}[0]`], {
        encoding: 'utf8',
      })
        .trim()
        .split(/\s+/)
        .map(Number);
  assert.deepEqual(
    [still.width, still.height],
    expectedStill,
    'Native primary HEIC display dimensions',
  );
  if (!syntheticMedia) {
    // Compare with an independent colour-managed conversion of the HEIC's own profile.
    const srgb = resolve(output, 'srgb-reference.icc');
    await writeFile(srgb, srgbIccProfile());
    const thumbnail = (...args) =>
      execFileSync('magick', [...args, '-resize', '24x32!', '-depth', '8', 'rgb:-'], {
        maxBuffer: 1 << 20,
      });
    const exported = thumbnail(resolve(output, 'ios.jpg'));
    const reference = thumbnail(`${originals[0]}[0]`, '-profile', srgb);
    const unmanaged = thumbnail(`${originals[0]}[0]`, '+profile', '*');
    const meanDifference = (a, b) =>
      a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
    const managed = meanDifference(exported, reference);
    const naive = meanDifference(exported, unmanaged);
    console.log(
      `HEIC colour: mean |Δ| vs sRGB reference ${managed.toFixed(2)}, vs unconverted ${naive.toFixed(2)}`,
    );
    assert(managed < naive, 'HEIC export is converted to sRGB');
    assert(managed <= 2.5, 'HEIC export matches the colour-managed reference');
  }
  if (syntheticMedia) {
    const rgb = await page.evaluate(
      async (base64) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return [...ctx.getImageData(160, 120, 1, 1).data].slice(0, 3);
      },
      (await readFile(resolve(output, 'ios.jpg'))).toString('base64'),
    );
    assert(
      rgb.every((value, index) => Math.abs(value - [51, 102, 153][index]) < 12),
      'HEIC solid-color fidelity',
    );
  }
  await panel.locator('.pf-grid-scroll').evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: resolve(output, 'desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: resolve(output, 'mobile.png') });
  if (engine === 'chromium') {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await context.setOffline(true);
    await page.reload();

    await openTool('iOS Live Photos');
    await panel.locator('input[type=file]').setInputFiles(originals);
    await panel.getByRole('button', { name: 'Process batch', exact: true }).click();
    await waitDone();
    console.log('Offline reload and conversion passed');
  }
  await context.setOffline(false);
  await openTool('Image compression');
  await page.locator('[data-active-tool="compression"]').waitFor();
  if (await panel.locator('.pf-tile').count()) {
    if (!(await panel.locator('.pf-panel-body').isVisible()))
      await panel.locator('.pf-panel-toggle').click();
    await panel.getByRole('button', { name: 'Clear all', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  }
  await panel.getByTestId('add-file-input').setInputFiles(resolve(output, 'ios.jpg'));
  await openItem(-1);
  await page.waitForFunction(
    () => {
      const button = document.querySelector('.pf-tool-panel:not([hidden]) .pf-download-current');
      return button && !button.disabled;
    },
    null,
    { timeout: 60000 },
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS: extraction, pairing, cancellation/retry, conversion, timestamps, downloads, responsive layout. Artifacts: ${output}`,
  );
} finally {
  await browser?.close();
  server.kill();
}
