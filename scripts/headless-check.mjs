// In-page headless API contract (window.picforge). Run against a served build or
// pnpm dev: PICFORGE_UI_URL, optional PICFORGE_UI_EXECUTABLE. Camera steps use the
// approved fixtures under sample/ and are skipped when those files are absent.
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.PICFORGE_UI_URL || 'http://127.0.0.1:5173';
const fixtures = {
  android: process.env.PICFORGE_SAMPLE_ANDROID || 'sample/android/1450.jpg',
  heic: process.env.PICFORGE_SAMPLE_IOS_HEIC || 'sample/ios/IMG_1539.HEIC',
  mov: process.env.PICFORGE_SAMPLE_IOS_MOV || 'sample/ios/IMG_1539.MOV',
};
const present = async (path) =>
  access(path).then(
    () => true,
    () => false,
  );

const browser = await chromium.launch(
  process.env.PICFORGE_UI_EXECUTABLE ? { executablePath: process.env.PICFORGE_UI_EXECUTABLE } : {},
);
const checks = [];
try {
  const page = await browser.newPage({ locale: 'en-US' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin);
  await page.waitForFunction(() => !!window.picforge);

  // Files reach the page the way an automation agent supplies them: a file input.
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'headless-check-input';
    input.hidden = true;
    document.body.append(input);
  });
  const choose = (paths) => page.locator('#headless-check-input').setInputFiles(paths);
  // Run one job over the chosen files and describe its outcome in plain data.
  const run = (operation, pick) =>
    page.evaluate(
      async ({ operation, pick }) => {
        const chosen = [...document.querySelector('#headless-check-input').files];
        const inputs = pick ? pick.map((index) => chosen[index]) : chosen;
        const progress = [];
        try {
          const result = await window.picforge.run(
            { operation, inputs },
            { onProgress: (ratio) => progress.push(ratio) },
          );
          const outputs = [];
          for (const output of result.outputs) {
            const bytes = new Uint8Array(await output.blob.arrayBuffer());
            const digest = await crypto.subtle.digest('SHA-256', bytes);
            outputs.push({
              role: output.role,
              name: output.name,
              type: output.blob.type,
              size: bytes.length,
              width: output.width,
              height: output.height,
              head: [...bytes.subarray(0, 12)],
              sha256: [...new Uint8Array(digest)]
                .map((byte) => byte.toString(16).padStart(2, '0'))
                .join(''),
            });
          }
          return { outputs, diagnostics: result.diagnostics, progress };
        } catch (error) {
          return { error: { name: error.name, code: error.code, class: error.class } };
        }
      },
      { operation, pick },
    );

  const api = await page.evaluate(() => ({
    version: window.picforge.version,
    types: window.picforge.operations.map((operation) => operation.type),
    frozen: Object.isFrozen(window.picforge),
  }));
  assert.match(api.version, /^\d+\.\d+\.\d+/);
  assert.deepEqual(api.types, [
    'compress',
    'motion.extract',
    'motion.compose',
    'live.motion',
    'live.convert',
  ]);
  assert(api.frozen);
  checks.push('discovery: version and five operations');

  // A generated 640x400 PNG keeps this step independent of any fixture.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 400;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 640, 400);
    gradient.addColorStop(0, '#1b4d3e');
    gradient.addColorStop(1, '#e8c468');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 640, 400);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'gradient.png', { type: 'image/png' }));
    document.querySelector('#headless-check-input').files = transfer.files;
  });
  const webp = await run({
    type: 'compress',
    settings: {
      outputFormat: 'webp',
      quality: 80,
      resize: { enabled: true, mode: 'percentage', percentage: 50 },
    },
  });
  assert.equal(webp.error, undefined, JSON.stringify(webp.error));
  assert.equal(webp.outputs.length, 1);
  assert.deepEqual(
    { ...webp.outputs[0], size: 0, head: 0, sha256: 0 },
    {
      role: 'image',
      name: 'gradient.webp',
      type: 'image/webp',
      width: 320,
      height: 200,
      size: 0,
      head: 0,
      sha256: 0,
    },
  );
  assert.equal(String.fromCharCode(...webp.outputs[0].head.slice(0, 4)), 'RIFF');
  assert.equal(webp.diagnostics.sourceSize, '640x400');
  assert.equal(webp.progress.at(-1), 1);
  const jpeg = await run({ type: 'compress' });
  assert.equal(jpeg.outputs[0].name, 'gradient.jpg');
  assert.deepEqual(jpeg.outputs[0].head.slice(0, 2), [0xff, 0xd8]);
  assert.deepEqual([jpeg.outputs[0].width, jpeg.outputs[0].height], [640, 400]);
  checks.push('compress: WebP at 50% and default JPEG');

  // Detail that JPEG cannot compress away, so quality visibly moves the size.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const context = canvas.getContext('2d');
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let index = 0; index < 4000; index += 1) {
      context.fillStyle = `hsl(${next() * 360} 70% ${20 + next() * 60}%)`;
      context.fillRect(next() * 800, next() * 600, 4 + next() * 40, 4 + next() * 40);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'detail.png', { type: 'image/png' }));
    document.querySelector('#headless-check-input').files = transfer.files;
  });
  const full = await run({ type: 'compress', settings: { quality: 90 } });
  const budget = Math.floor(full.outputs[0].size / 2);
  const fitted = await run({ type: 'compress', settings: { quality: 90 }, targetBytes: budget });
  assert.equal(fitted.error, undefined, JSON.stringify(fitted.error));
  assert(fitted.outputs[0].size <= budget, `${fitted.outputs[0].size} > ${budget}`);
  assert(fitted.outputs[0].size > budget * 0.8, 'the search should land close to the budget');
  assert(Number(fitted.diagnostics.quality) < 90);
  assert(Number(fitted.diagnostics.attempts) <= 8);
  assert.deepEqual([fitted.outputs[0].width, fitted.outputs[0].height], [800, 600]);
  assert.equal(
    (await run({ type: 'compress', settings: { quality: 90 }, targetBytes: full.outputs[0].size }))
      .diagnostics.attempts,
    '1',
  );
  assert.deepEqual((await run({ type: 'compress', targetBytes: 200 })).error, {
    name: 'JobError',
    code: 'targetUnreachable',
    class: 'settings',
  });
  checks.push(
    `compress to size: ${full.outputs[0].size} → ${fitted.outputs[0].size} bytes at quality ${fitted.diagnostics.quality} in ${fitted.diagnostics.attempts} encodes`,
  );

  assert.deepEqual((await run({ type: 'compress', settings: { outputFormat: 'bmp' } })).error, {
    name: 'JobError',
    code: 'invalidSettings',
    class: 'settings',
  });
  assert.deepEqual((await run({ type: 'motion.extract' })).error, {
    name: 'JobError',
    code: 'unsupported',
    class: 'input',
  });
  const cancelled = await page.evaluate(async () => {
    const controller = new AbortController();
    const [file] = document.querySelector('#headless-check-input').files;
    const job = window.picforge.run(
      { operation: { type: 'compress', settings: { outputFormat: 'avif' } }, inputs: [file] },
      { signal: controller.signal },
    );
    controller.abort();
    return job.then(
      () => 'resolved',
      (error) => error.name,
    );
  });
  assert.equal(cancelled, 'AbortError');
  // The pool must still serve a job after one was cancelled.
  assert.equal((await run({ type: 'compress' })).outputs?.length, 1);
  checks.push(
    'errors carry code and class; cancellation rejects with AbortError and leaves the pool usable',
  );

  if (await present(fixtures.android)) {
    await choose([fixtures.android]);
    const split = await run({ type: 'motion.extract' });
    assert.equal(split.error, undefined, JSON.stringify(split.error));
    assert.deepEqual(
      split.outputs.map((output) => [output.role, output.type]),
      [
        ['still', 'image/jpeg'],
        ['video', 'video/mp4'],
      ],
    );
    // Extraction is a byte split: the two outputs add up to the source file.
    const sourceSize = await page.evaluate(
      () => document.querySelector('#headless-check-input').files[0].size,
    );
    assert.equal(split.outputs[0].size + split.outputs[1].size, sourceSize);
    assert.equal(String.fromCharCode(...split.outputs[1].head.slice(4, 8)), 'ftyp');
    checks.push('motion.extract: JPEG + MP4 reconstruct the source length');
  }

  if ((await present(fixtures.heic)) && (await present(fixtures.mov))) {
    await choose([fixtures.heic, fixtures.mov]);
    const live = await run({ type: 'live.convert' });
    assert.equal(live.error, undefined, JSON.stringify(live.error));
    assert.deepEqual(
      live.outputs.map((output) => [output.role, output.type]),
      [
        ['still', 'image/jpeg'],
        ['video', 'video/mp4'],
      ],
    );
    assert.deepEqual(live.outputs[0].head.slice(0, 2), [0xff, 0xd8]);
    assert.equal(String.fromCharCode(...live.outputs[1].head.slice(4, 8)), 'ftyp');
    assert.equal(live.diagnostics.pairing, 'verified');
    assert(['webcodecs', 'ffmpeg'].includes(live.diagnostics.videoEngine));
    assert(live.progress.every((ratio, index, all) => index === 0 || ratio >= all[index - 1]));
    checks.push(
      `live.convert: verified pair → JPEG + MP4 (${live.diagnostics.videoEngine}, ${live.diagnostics.imageDecoder})`,
    );
  }

  if ((await present(fixtures.heic)) && (await present(fixtures.mov))) {
    // The chain an iPhone-to-Android move needs: convert, compose, and read it back.
    await choose([fixtures.heic, fixtures.mov]);
    const chain = await page.evaluate(async () => {
      const sha = async (blob) =>
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
      const inputs = [...document.querySelector('#headless-check-input').files];
      const live = await window.picforge.run({ operation: { type: 'live.convert' }, inputs });
      const [still, video] = live.outputs.map(
        (output) => new File([output.blob], output.name, { type: output.blob.type }),
      );
      const composed = await window.picforge.run({
        operation: { type: 'motion.compose', presentationTimestampUs: 0 },
        inputs: [still, video],
      });
      const motion = new File([composed.outputs[0].blob], composed.outputs[0].name);
      const split = await window.picforge.run({
        operation: { type: 'motion.extract' },
        inputs: [motion],
      });
      const again = await window.picforge
        .run({ operation: { type: 'motion.compose' }, inputs: [motion, video] })
        .then(
          () => 'resolved',
          (error) => error.code,
        );
      return {
        name: motion.name,
        size: motion.size,
        parts: still.size + video.size,
        video: await sha(video),
        extracted: await sha(split.outputs[1].blob),
        stillGrowth: split.outputs[0].blob.size - still.size,
        again,
      };
    });
    assert.equal(chain.name, 'IMG_1539.MP.jpg');
    assert.equal(chain.extracted, chain.video, 'the extracted video is the composed one');
    // Only the XMP segment is added to the still.
    assert(chain.stillGrowth > 500 && chain.stillGrowth < 2000, String(chain.stillGrowth));
    assert.equal(chain.size, chain.parts + chain.stillGrowth);
    assert.equal(chain.again, 'alreadyMotion');
    // The combined operation gives the same kind of file in one job.
    const direct = await run({ type: 'live.motion' });
    assert.equal(direct.error, undefined, JSON.stringify(direct.error));
    assert.deepEqual(
      direct.outputs.map((output) => [output.role, output.name, output.type]),
      [['motion', 'IMG_1539.MP.jpg', 'image/jpeg']],
    );
    assert.deepEqual(direct.outputs[0].head.slice(0, 2), [0xff, 0xd8]);
    assert.equal(direct.diagnostics.pairing, 'verified');
    checks.push(
      'motion.compose and live.motion: Live Photo → Motion Photo → identical video on extraction',
    );
  }

  if (await present(fixtures.android)) {
    // A camera original with an MPF index (gain map) must be refused, not damaged.
    await choose([fixtures.android]);
    const refused = await page.evaluate(async () => {
      const [photo] = document.querySelector('#headless-check-input').files;
      const split = await window.picforge.run({
        operation: { type: 'motion.extract' },
        inputs: [photo],
      });
      const [still, video] = split.outputs.map(
        (output) => new File([output.blob], output.name, { type: output.blob.type }),
      );
      return window.picforge
        .run({ operation: { type: 'motion.compose' }, inputs: [still, video] })
        .then(
          () => 'resolved',
          (error) => error.code,
        );
    });
    assert.equal(refused, 'alreadyMotion');
    checks.push('motion.compose: refuses a still that already declares a Motion Photo');
  }

  if (await present(fixtures.heic)) {
    await choose([fixtures.heic]);
    const still = await run({ type: 'compress', settings: { outputFormat: 'webp' } });
    assert.equal(still.error, undefined, JSON.stringify(still.error));
    const [image] = still.outputs;
    assert.equal(still.diagnostics.engine, 'heic');
    assert.equal(image.type, 'image/webp');
    assert.equal(String.fromCharCode(...image.head.slice(0, 4)), 'RIFF');
    assert.equal(still.diagnostics.sourceSize, `${image.width}x${image.height}`);
    // The same geometry as any other source: half size, and a centred square crop.
    const half = await run({
      type: 'compress',
      settings: { resize: { enabled: true, mode: 'percentage', percentage: 50 } },
    });
    assert.deepEqual(
      [half.outputs[0].width, half.outputs[0].height],
      [Math.round(image.width / 2), Math.round(image.height / 2)],
    );
    assert.deepEqual(half.outputs[0].head.slice(0, 2), [0xff, 0xd8]);
    const square = await run({
      type: 'compress',
      settings: {
        outputFormat: 'webp',
        resize: { enabled: true, mode: 'absolute', maxWidth: 256, maxHeight: 256, method: 'cover' },
      },
    });
    assert.deepEqual([square.outputs[0].width, square.outputs[0].height], [256, 256]);
    checks.push(`compress HEIC: ${image.width}x${image.height} → WebP, 50% JPEG and 256px cover`);

    // What the camera recorded: read it, carry it into each format that can
    // hold it, and check that the result still decodes.
    const kept = await page.evaluate(async () => {
      const [source] = document.querySelector('#headless-check-input').files;
      const out = { source: await window.picforge.inspect(source), results: {} };
      const small = { enabled: true, mode: 'percentage', percentage: 10 };
      for (const [name, outputFormat, keepMetadata] of [
        ['jpeg', 'mozjpeg', 'all'],
        ['png', 'oxipng', 'all'],
        ['webp', 'webp', 'all'],
        ['avif', 'avif', 'all'],
        ['bare', 'mozjpeg', 'withoutLocation'],
        ['none', 'mozjpeg', undefined],
      ]) {
        const result = await window.picforge.run({
          operation: {
            type: 'compress',
            settings: { outputFormat, resize: small },
            ...(keepMetadata ? { keepMetadata } : {}),
          },
          inputs: [source],
        });
        const bitmap = await createImageBitmap(result.outputs[0].blob);
        out.results[name] = {
          summary: await window.picforge.inspect(result.outputs[0].blob),
          metadata: result.diagnostics.metadata,
          size: [bitmap.width, bitmap.height, result.outputs[0].width, result.outputs[0].height],
        };
      }
      return out;
    });
    assert.ok(kept.source.model, 'the fixture carries a camera model');
    for (const name of ['jpeg', 'png', 'webp', 'avif']) {
      assert.deepEqual(kept.results[name].summary, kept.source, name);
      assert.equal(kept.results[name].metadata, 'kept');
    }
    const { location, ...withoutLocation } = kept.source;
    assert.deepEqual(kept.results.bare.summary, withoutLocation);
    assert.deepEqual(kept.results.none.summary, {});
    assert.equal(kept.results.none.metadata, undefined);
    // Upright pixels and an upright orientation tag: decoding gives the encoded size.
    for (const { size } of Object.values(kept.results))
      assert.deepEqual(size.slice(0, 2), size.slice(2));
    checks.push(
      `metadata: ${kept.source.model}${location ? ' with location' : ''} kept in JPEG, PNG, WebP and AVIF, removable, absent by default`,
    );
  }

  // The interface queue is untouched by headless jobs.
  assert.equal(await page.locator('.pf-tile').count(), 0);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ browser: browser.version(), checks }, null, 2));
} finally {
  await browser.close();
}
