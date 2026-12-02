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
| `compress` | One image, including HEIC | One `image`: JPEG (`mozjpeg`, default), `webp`, `avif` or PNG (`oxipng`), optionally resized; metadata stripped unless `keepMetadata` is set. Animated GIF/APNG require `webp`. |
| `motion.extract` | One Android Motion Photo JPEG | `still` and `video`: the original JPEG and MP4 bytes, not re-encoded. |
| `motion.compose` | One JPEG and one MP4 | One `motion`: a Google Motion Photo (`name.MP.jpg`). Neither input is re-encoded. |
| `live.motion` | One HEIC/HEIF/JPEG still and one MOV/MP4 video | One `motion`: the Live Photo as a Google Motion Photo. |
| `live.convert` | A HEIC/HEIF/JPEG still, a MOV/MP4 video, or one of each | `still` (sRGB JPEG) and/or `video` (H.264/AAC MP4). |

`compress` also accepts `targetBytes` beside `settings`: the highest quality whose
output fits is used, never above `settings.quality` and never below `minQuality`
(default 10). A file that already fits costs one encode; otherwise the search takes
at most seven more, each a full encode, so slow formats such as AVIF take
correspondingly longer. When nothing fits, or the format is lossless, the job
fails with `targetUnreachable`; request a smaller resize target or another format.
`diagnostics.quality` and `diagnostics.attempts` report the outcome.

`keepMetadata` (`'none'` by default, `'withoutLocation'` or `'all'`) carries the
source's Exif into the output. The block is rebuilt, not copied: orientation is
set to upright because the pixels already are, and the thumbnail, maker note,
pixel dimensions and embedded XMP/IPTC/ICC blobs are left out; the location is
included only with `'all'`. Every format carries it; in AVIF it becomes an Exif
item described by the picture.
`diagnostics.metadata` is `kept`, `absent` (the source has none) or `unsupported`
(animated output). With `targetBytes`, the limit includes the block.

`picforge.inspect(file)` resolves with what the camera recorded in a JPEG, PNG,
WebP, HEIC or AVIF file (`make`, `model`, `lens`, `software`, `taken`,
`exposureTime` in seconds, `fNumber`, `iso`, `focalLength` in millimetres and
`location` with `latitude`, `longitude` and optionally `altitude`), each present
only when the file has it. A file without Exif gives an empty object.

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
the default -1 leaves it unset. `live.motion` does both steps for an iOS Live Photo: it converts the pair as
`live.convert` does, then joins the results as `motion.compose` does.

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

## Agent tools (WebMCP)

Where the browser offers `document.modelContext` (a draft API, in an origin trial
at the time of writing), the interface registers tools for an
agent running in that browser. A tool call carries JSON, not files, so the tools
act on the files the user has put in the inbox; `picforge.run` above remains the
way to process a `File` from script.

| Tool | Does |
| --- | --- |
| `picforge_list` | Items (id, name, kind, state, source size, outputs, error) and the image settings. |
| `picforge_configure` | Changes `format` (`jpeg`, `webp`, `avif`, `png`), `quality`, `scalePercent`, `longestSide`, `maxBytes`, `metadata` for images and `livePhoto` (`becomes`, `video`, `frameRate`, `sound`) for Live Photos, and re-processes what the change applies to. |
| `picforge_set_item` | Gives one image its own `format` (or `null`), or sets what a Live Photo `becomes` (`files`, `motion`). |
| `picforge_wait` | Resolves when nothing is waiting or running, with the same listing. |
| `picforge_inspect` | What the camera recorded in an item's source. |
| `picforge_download` | Saves one item's results, or all of them, to the user's downloads. |
| `picforge_retry` | Runs cancelled and retryable failed items again. |
| `picforge_remove` | Removes one item. |

Changes made through the tools show in the interface, and a rejected call carries
a message saying what to send instead. The tools are withdrawn when the interface
unmounts.

## Checking

`node scripts/headless-check.mjs` (with `PICFORGE_UI_URL`, optional
`PICFORGE_UI_EXECUTABLE`) exercises discovery, compression, error classes,
cancellation and, when the approved fixtures under `sample/` are present, real
Motion Photo extraction, Live Photo conversion, HEIC compression and the
convert → compose → extract round trip.
