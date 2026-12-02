# Headless API

Every page exposes `window.picforge`, so a script or a browser-driving agent can
run the same jobs as the interface without operating it. Jobs run in the page, on
the same Worker pool, memory budget and FFmpeg lane as the interface; nothing is
uploaded and there is no HTTP endpoint. Engines load on first use.

```js
const { outputs, diagnostics } = await picforge.run(
  {
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  },
  { signal, onProgress: (ratio) => {} }, // both optional; ratio runs from 0 to 1
);
// outputs: [{ role, name, blob, width?, height? }]
```

`picforge.version` is the application version. `picforge.operations` describes
each operation and its settings for callers discovering the API at runtime.

## Operations

| Type | Inputs | Outputs |
| --- | --- | --- |
| `compress` | One image, including HEIC | One `image`: JPEG (`mozjpeg`, default), `webp`, `avif` or PNG (`oxipng`), optionally resized; metadata stripped. Animated GIF/APNG require `webp`. |
| `motion.extract` | One Android Motion Photo JPEG | `still` and `video`: the original JPEG and MP4 bytes, not re-encoded. |
| `motion.compose` | One JPEG and one MP4 | One `motion`: a Google Motion Photo (`name.MP.jpg`). Neither input is re-encoded. |
| `live.convert` | A HEIC/HEIF/JPEG still, a MOV/MP4 video, or one of each | `still` (sRGB JPEG) and/or `video` (H.264/AAC MP4). |

`compress` also accepts `targetBytes` beside `settings`: the highest quality whose
output fits is used, never above `settings.quality` and never below `minQuality`
(default 10). A file that already fits costs one encode; otherwise the search takes
at most seven more, each a full encode, so slow formats such as AVIF take
correspondingly longer. When nothing fits, or the format is lossless, the job
fails with `targetUnreachable`; request a smaller resize target or another format.
`diagnostics.quality` and `diagnostics.attempts` report the outcome.

A HEIC source is decoded by the Live Photo decoder (the browser's where it is
qualified, otherwise libheif), converted to sRGB and resized with the same
geometry as other sources; `diagnostics.engine` is `heic`. A HEIC whose colour
profile cannot be converted (LUT-only ICC) can only become JPEG, which carries the
profile; other formats fail with `colorProfile`. HEIC sources over 100 MB or
50 megapixels are refused.

`motion.compose` writes Motion Photo format 1.0: an XMP packet declaring the motion
photo and its container directory, then the MP4 bytes. The still keeps every
segment except its previous XMP, which the new packet replaces. A still that
already declares a Motion Photo fails with `alreadyMotion`, and one with an MPF
index (for example an Ultra HDR gain map) with `multiPicture`, because its offsets
would no longer hold. `presentationTimestampUs` sets the video time of the still;
the default -1 leaves it unset. To turn an iOS Live Photo into a Motion Photo, run
`live.convert` and pass its two outputs to `motion.compose`.

Omitted settings take the interface defaults. `compress` settings are merged onto
them, quality is clamped to 0–100 and advanced options of another format are
dropped. A `live.convert` pair is checked against Apple's content identifiers when
both halves carry one; `diagnostics.pairing` reports `verified` or `unverified`.
`diagnostics` describes how a result was produced and is not a stable contract.

## Outcomes

A job resolves with its outputs, or rejects once:

- with an `AbortError` when its `signal` is aborted;
- otherwise with a `JobError` carrying a stable `code` and a `class`.

| Class | Meaning | Codes |
| --- | --- | --- |
| `input` | The files cannot be used | `unsupported`, `ambiguous`, `mismatch`, `invalidMotion`, `invalidHeic`, `tooManyPixels`, `tooLarge`, `colorProfile`, `alreadyMotion`, `multiPicture`, `imageLimit`, `animation.*` |
| `settings` | A different request may work | `invalidSettings`, `resizeTarget`, `targetUnreachable`, `animation.format`, `animation.settings` |
| `timeout` | A watchdog expired | `timeout`, `animation.timeout` |
| `runtime` | Engine or infrastructure fault; a retry may succeed | `engineFailed`, `videoFailed`, `animation.engine` |

The source and pixel limits of the interface apply unchanged.

## Checking

`node scripts/headless-check.mjs` (with `PICFORGE_UI_URL`, optional
`PICFORGE_UI_EXECUTABLE`) exercises discovery, compression, error classes,
cancellation and, when the approved fixtures under `sample/` are present, real
Motion Photo extraction, Live Photo conversion, HEIC compression and the
convert → compose → extract round trip.
