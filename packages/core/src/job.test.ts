import { beforeEach, describe, expect, it, vi } from 'vitest';

const processMedia = vi.fn();
const readLivePhotoIdentifier = vi.fn();
const compressImage = vi.fn();
vi.mock('./motion/processor', () => ({ processMedia }));
vi.mock('./motion/appleIdentifier', () => ({ readLivePhotoIdentifier }));
const compressToSize = vi.fn();
vi.mock('./compress', async () => {
  class CompressError extends Error {
    constructor(
      message: string,
      readonly errorClass: string,
      readonly rejected = false,
    ) {
      super(message);
    }
  }
  return {
    CompressError,
    TARGET_UNREACHABLE: 'Target size: unreachable',
    compressImage,
    compressToSize,
  };
});

const { JobError, runJob } = await import('./job');
const { CompressError } = await import('./compress');

const file = (name: string) => new File(['x'], name);
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (error: unknown) => error,
  );

beforeEach(() => {
  processMedia.mockReset();
  compressImage.mockReset();
  compressToSize.mockReset();
  readLivePhotoIdentifier.mockReset();
});

describe('runJob', () => {
  it('extracts a Motion Photo into named still and video outputs', async () => {
    const [image, video] = [new Blob(['i']), new Blob(['v'])];
    processMedia.mockResolvedValue({ image, video });
    const progress: number[] = [];
    const result = await runJob(
      { operation: { type: 'motion.extract' }, inputs: [file('PXL_1.MP.jpg')] },
      { onProgress: (ratio) => progress.push(ratio) },
    );
    expect(processMedia.mock.calls[0][1]).toBe(true);
    expect(result.outputs).toEqual([
      { role: 'still', name: 'PXL_1.MP.jpg', blob: image },
      { role: 'video', name: 'PXL_1.MP.mp4', blob: video },
    ]);
    expect(progress.at(-1)).toBe(1);
  });

  it('rejects inputs an operation cannot take before any engine runs', async () => {
    const extract = { type: 'motion.extract' } as const;
    const convert = { type: 'live.convert' } as const;
    const cases = [
      [{ operation: extract, inputs: [] }, 'unsupported'],
      [{ operation: extract, inputs: [file('a.heic')] }, 'unsupported'],
      [{ operation: extract, inputs: [file('a.jpg'), file('b.jpg')] }, 'ambiguous'],
      [{ operation: convert, inputs: [file('a.heic'), file('a.aae')] }, 'unsupported'],
      [{ operation: convert, inputs: [file('a.heic'), file('b.jpg')] }, 'ambiguous'],
    ] as const;
    for (const [job, code] of cases) {
      const error = await failure(runJob(job));
      expect(error).toBeInstanceOf(JobError);
      expect(error).toMatchObject({ code, class: 'input' });
    }
    expect(processMedia).not.toHaveBeenCalled();
  });

  it('verifies a Live Photo pair only when both halves carry an identifier', async () => {
    processMedia.mockResolvedValue({ image: new Blob(), video: new Blob(), videoEngine: 'ffmpeg' });
    const job = {
      operation: { type: 'live.convert', settings: { quality: 70 } },
      inputs: [file('IMG_1.MOV'), file('IMG_1.HEIC')],
    } as const;

    readLivePhotoIdentifier.mockResolvedValue('A');
    const verified = await runJob(job);
    expect(verified.diagnostics).toEqual({ pairing: 'verified', videoEngine: 'ffmpeg' });
    expect(verified.outputs.map((output) => output.name)).toEqual(['IMG_1.jpg', 'IMG_1.mp4']);
    expect(processMedia.mock.calls[0][2]).toMatchObject({ quality: 70, fps: 'source' });

    readLivePhotoIdentifier.mockResolvedValueOnce('A').mockResolvedValueOnce(undefined);
    expect((await runJob(job)).diagnostics.pairing).toBe('unverified');

    readLivePhotoIdentifier.mockResolvedValueOnce('A').mockResolvedValueOnce('B');
    expect(await failure(runJob(job))).toMatchObject({ code: 'mismatch', class: 'input' });
    expect(processMedia).toHaveBeenCalledTimes(2);
  });

  it('classifies engine failures and keeps the cause', async () => {
    const job = { operation: { type: 'live.convert' }, inputs: [file('a.mov')] } as const;
    for (const [message, code, errorClass] of [
      ['tooLarge', 'tooLarge', 'input'],
      ['timeout', 'timeout', 'timeout'],
      ['videoFailed', 'videoFailed', 'runtime'],
      ['RuntimeError: memory access out of bounds', 'engineFailed', 'runtime'],
    ]) {
      const cause = new Error(message);
      processMedia.mockRejectedValueOnce(cause);
      expect(await failure(runJob(job))).toMatchObject({ code, class: errorClass, cause });
    }
  });

  it('compresses one image with settings merged onto the defaults', async () => {
    const blob = new Blob(['w']);
    compressImage.mockResolvedValue({
      blob,
      size: 1,
      width: 800,
      height: 600,
      originalWidth: 1600,
      originalHeight: 1200,
      engine: 'compat',
    });
    const result = await runJob({
      operation: {
        type: 'compress',
        settings: { outputFormat: 'webp', quality: 140, advanced: { progressive: true } },
      },
      inputs: [file('holiday.final.png')],
    });
    expect(result).toEqual({
      outputs: [{ role: 'image', name: 'holiday.final.webp', blob, width: 800, height: 600 }],
      diagnostics: { engine: 'compat', sourceSize: '1600x1200' },
    });
    const { settings } = compressImage.mock.calls[0][0];
    // Clamped, with another format's advanced option dropped and resize defaults kept.
    expect(settings).toMatchObject({ outputFormat: 'webp', quality: 100, advanced: {} });
    expect(settings.resize).toMatchObject({ enabled: false, method: 'contain' });
  });

  it('searches for a target size only when one is requested', async () => {
    const image = {
      blob: new Blob(['j']),
      size: 1,
      width: 4,
      height: 3,
      originalWidth: 4,
      originalHeight: 3,
      engine: 'compat',
    };
    compressToSize.mockResolvedValue({ ...image, quality: 62, attempts: 5 });
    const job = {
      operation: { type: 'compress', settings: { quality: 90 }, targetBytes: 200_000 },
      inputs: [file('a.png')],
    } as const;
    const result = await runJob(job);
    expect(compressToSize.mock.calls[0][1]).toEqual({
      targetBytes: 200_000,
      minQuality: undefined,
    });
    expect(compressToSize.mock.calls[0][0].settings.quality).toBe(90);
    expect(result.diagnostics).toMatchObject({ quality: '62', attempts: '5' });
    expect(compressImage).not.toHaveBeenCalled();

    compressToSize.mockRejectedValue(
      new CompressError('Target size: unreachable', 'settings', true),
    );
    expect(await failure(runJob(job))).toMatchObject({
      code: 'targetUnreachable',
      class: 'settings',
    });
    for (const targetBytes of [0, -5, Number.NaN, '200kb'])
      expect(
        await failure(runJob({ ...job, operation: { ...job.operation, targetBytes } } as never)),
      ).toMatchObject({ code: 'invalidSettings' });
  });

  it('refuses malformed compression requests before any engine runs', async () => {
    const png = file('a.png');
    const cases = [
      [{ operation: { type: 'compress' }, inputs: [] }, 'unsupported', 'input'],
      [{ operation: { type: 'compress' }, inputs: [png, png] }, 'ambiguous', 'input'],
      [
        { operation: { type: 'compress', settings: { outputFormat: 'bmp' } }, inputs: [png] },
        'invalidSettings',
        'settings',
      ],
      [{ operation: { type: 'rotate' }, inputs: [png] }, 'invalidSettings', 'settings'],
      [{ operation: { type: 'compress' }, inputs: ['a.png'] }, 'unsupported', 'input'],
    ] as const;
    for (const [job, code, errorClass] of cases)
      expect(await failure(runJob(job as never))).toMatchObject({ code, class: errorClass });
    expect(compressImage).not.toHaveBeenCalled();
  });

  it('maps compression failures to stable codes and keeps their class', async () => {
    const job = { operation: { type: 'compress' }, inputs: [file('a.png')] } as const;
    for (const [error, code, errorClass] of [
      [new CompressError('Image too large: 90MP', 'input', true), 'imageLimit', 'input'],
      [new CompressError('Image too large: target', 'settings', true), 'resizeTarget', 'settings'],
      [new CompressError('Animation: format', 'settings'), 'animation.format', 'settings'],
      [new CompressError('HEIC: invalidHeic', 'input'), 'invalidHeic', 'input'],
      [new CompressError('HEIC: colorProfile', 'input'), 'colorProfile', 'input'],
      [new CompressError('Task timed out after 1ms', 'timeout'), 'timeout', 'timeout'],
      [new CompressError('worker crashed', 'runtime'), 'engineFailed', 'runtime'],
    ] as const) {
      compressImage.mockRejectedValueOnce(error);
      expect(await failure(runJob(job))).toMatchObject({ code, class: errorClass, cause: error });
    }
  });

  it('composes a Motion Photo from one JPEG and one MP4', async () => {
    const still = new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 0xff, 0xd9])],
      'IMG_1.jpg',
      { type: 'image/jpeg' },
    );
    const video = new File(
      [new Uint8Array([0, 0, 0, 16]), 'ftypmp42', new Uint8Array(4)],
      'IMG_1.mp4',
    );
    const result = await runJob({ operation: { type: 'motion.compose' }, inputs: [video, still] });
    expect(result.outputs).toHaveLength(1);
    expect(result.outputs[0]).toMatchObject({ role: 'motion', name: 'IMG_1.MP.jpg' });
    expect(result.outputs[0].blob.size).toBeGreaterThan(still.size + video.size);
    expect(result.diagnostics.videoBytes).toBe(String(video.size));

    for (const [inputs, code] of [
      [[still], 'unsupported'],
      [[still, file('a.mov')], 'unsupported'],
      [[still, still, video], 'ambiguous'],
      [[new File(['not a jpeg'], 'a.jpg'), video], 'unsupported'],
    ] as const)
      expect(
        await failure(runJob({ operation: { type: 'motion.compose' }, inputs })),
      ).toMatchObject({ code, class: 'input' });
  });

  it('turns a Live Photo into one Motion Photo', async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 0xff, 0xd9])]);
    const mp4 = new Blob([new Uint8Array([0, 0, 0, 16]), 'ftypmp42', new Uint8Array(4)]);
    processMedia.mockResolvedValue({ image: jpeg, video: mp4, videoEngine: 'webcodecs' });
    readLivePhotoIdentifier.mockResolvedValue('A');
    const progress: number[] = [];
    const result = await runJob(
      { operation: { type: 'live.motion' }, inputs: [file('IMG_9.HEIC'), file('IMG_9.MOV')] },
      { onProgress: (ratio) => progress.push(ratio) },
    );
    expect(result.outputs).toHaveLength(1);
    expect(result.outputs[0]).toMatchObject({ role: 'motion', name: 'IMG_9.MP.jpg' });
    expect(result.outputs[0].blob.size).toBeGreaterThan(jpeg.size + mp4.size);
    expect(result.diagnostics).toMatchObject({
      pairing: 'verified',
      videoEngine: 'webcodecs',
      videoBytes: String(mp4.size),
    });
    expect(progress.at(-1)).toBe(1);

    processMedia.mockClear();
    for (const inputs of [
      [file('IMG_9.HEIC')],
      [file('IMG_9.MOV')],
      [file('a.heic'), file('b.heic')],
    ])
      expect(await failure(runJob({ operation: { type: 'live.motion' }, inputs }))).toMatchObject({
        code: 'unsupported',
        class: 'input',
      });
    expect(processMedia).not.toHaveBeenCalled();
  });

  it('reports cancellation as an AbortError, never as a failure', async () => {
    const job = { operation: { type: 'live.convert' }, inputs: [file('a.mov')] } as const;
    const aborted = new AbortController();
    aborted.abort();
    expect(await failure(runJob(job, { signal: aborted.signal }))).toMatchObject({
      name: 'AbortError',
    });
    expect(processMedia).not.toHaveBeenCalled();

    // An engine error raised while the job is being cancelled is still a cancellation.
    const controller = new AbortController();
    processMedia.mockImplementation(async () => {
      controller.abort();
      throw new Error('videoFailed');
    });
    const error = await failure(runJob(job, { signal: controller.signal }));
    expect(error).not.toBeInstanceOf(JobError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});

describe('compress with keepMetadata', () => {
  // A JPEG whose Exif says: made by "Acme", turned sideways.
  const tiff = [
    ...[0x49, 0x49, 42, 0, 8, 0, 0, 0, 2, 0],
    ...[0x0f, 0x01, 2, 0, 5, 0, 0, 0, 38, 0, 0, 0],
    ...[0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0],
    ...[0, 0, 0, 0],
    ...[0x41, 0x63, 0x6d, 0x65, 0, 0],
  ];
  const source = () =>
    new File(
      [
        Uint8Array.from([
          ...[0xff, 0xd8, 0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0],
          ...tiff,
          ...[0xff, 0xd9],
        ]),
      ],
      'a.jpg',
    );
  const encoded = () => ({
    blob: new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 0xff, 0xd9])], {
      type: 'image/jpeg',
    }),
    width: 4,
    height: 3,
    originalWidth: 4,
    originalHeight: 3,
    engine: 'compat',
  });

  it('adds the rebuilt block to the output and counts it against a size limit', async () => {
    const { describeExif, readExif } = await import('./metadata');
    compressImage.mockResolvedValue(encoded());
    const plain = await runJob({ operation: { type: 'compress' }, inputs: [source()] });
    expect(plain.outputs[0].blob.size).toBe(9);
    expect(plain.diagnostics.metadata).toBeUndefined();

    const kept = await runJob({
      operation: { type: 'compress', keepMetadata: 'all' },
      inputs: [source()],
    });
    expect(kept.diagnostics.metadata).toBe('kept');
    expect(kept.outputs[0].blob.type).toBe('image/jpeg');
    expect(describeExif((await readExif(kept.outputs[0].blob))!)).toEqual({ make: 'Acme' });

    compressToSize.mockResolvedValue({ ...encoded(), quality: 60, attempts: 2 });
    await runJob({
      operation: { type: 'compress', keepMetadata: 'all', targetBytes: 1000 },
      inputs: [source()],
    });
    const budget = compressToSize.mock.calls[0][1].targetBytes as number;
    expect(budget).toBeLessThan(1000);
    expect(budget + kept.outputs[0].blob.size - 9).toBeLessThanOrEqual(1000);
  });

  it('reports a source without Exif, an output it cannot be placed in, and a bad value', async () => {
    compressImage.mockResolvedValue(encoded());
    const none = await runJob({
      operation: { type: 'compress', keepMetadata: 'all' },
      inputs: [file('a.png')],
    });
    expect(none.diagnostics.metadata).toBe('absent');
    expect(none.outputs[0].blob.size).toBe(9);
    const avif = await runJob({
      operation: { type: 'compress', keepMetadata: 'all', settings: { outputFormat: 'avif' } },
      inputs: [source()],
    });
    expect(avif.diagnostics.metadata).toBe('unsupported');
    expect(avif.outputs[0].blob.size).toBe(9);
    expect(
      await failure(
        runJob({
          operation: { type: 'compress', keepMetadata: 'yes' as never },
          inputs: [source()],
        }),
      ),
    ).toMatchObject({ code: 'invalidSettings', class: 'settings' });
  });
});
