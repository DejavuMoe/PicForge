<img src="packages/app/src/assets/logo.svg" width="56" height="56" align="right" alt="">

# PicForge

Compress images, split Android Motion Photos, and convert iOS Live Photos in one place. An open-source toolbox that runs in your browser and keeps your files on your device.

[Open PicForge](https://picforge.de) · **English** · [简体中文](docs/readme/README.zh-CN.md) · [繁體中文](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md)

![PicForge's board: ten processed pictures with their savings, and the floating dock with the batch settings](docs/assets/readme/board-en.jpg)

_The current interface, processing generated scenery (no personal photos). Sizes shown are actual results for these images, not a compression benchmark._

## One inbox

PicForge is a single screen. Drop, paste or pick files, open them with the installed app, or share them to it. Each file is classified on arrival and gets the operation its kind supports; there are no tools or tabs to choose between.

| You add | PicForge | Result |
| --- | --- | --- |
| **Images**: JPEG, PNG, WebP, AVIF, HEIC, GIF/APNG, BMP, SVG (subject to browser decoding support) | Compresses, converts and optionally resizes | JPEG, WebP, PNG or AVIF; animations: WebP only |
| **iOS Live Photos**: a HEIC/HEIF and a MOV | Pairs them by Apple's Live Photo identifier, or by filename when a file lacks it, and converts them for sharing | JPEG + H.264 MP4 (optional AAC audio), or one Motion Photo |
| **Android Motion Photos**: a JPG with an appended video | Splits it, without re-encoding | The original JPG + MP4 |
| **A JPEG and an MP4** | Joins them, without re-encoding | One Motion Photo |

- **One dock for the batch.** The floating dock shows settings only for the kinds you added: format, quality, dimensions (a percentage or a longest side) and a largest file size for images; target, video preset, frame rate and sound for Live Photos. A change redoes only the kind it applies to, and nothing on the board jumps while work is in progress.
- **Per-item overrides.** Give one image its own format, or choose what one Live Photo becomes, then return it to the inbox setting. Later batch edits leave overrides alone.
- **Darkroom comparison.** Open any item to compare original and result with a split divider, or switch to 100% and hold to see the original. Step between items with the arrow keys.
- **Camera details.** Exif is stripped by default. Choose to keep it without the location, or keep it all, and see what the camera recorded first.
- **Everything stays local.** Results stay in browser memory until you download one file, everything as a ZIP, or save into a folder you pick (where the browser allows it). Animated GIF/APNG exports as [animated WebP](docs/animation-pipeline.md); other formats report a settings error rather than silently exporting only the first frame.

<details>
<summary>View the comparison and the empty stage</summary>

**Darkroom comparison**

![An open item: a split divider between original and result, the saving, the format of this image and its download](docs/assets/readme/detail-en.jpg)

**The empty stage, in the dark theme**

![The empty stage in the dark theme: drop target, supported formats, and a footer with the version and the Agent API button](docs/assets/readme/empty-dark-en.jpg)

All images are generated artwork; the Motion Photo on the board was composed from one of them and a short generated clip. They show real results, not camera compatibility tests. [Image provenance](docs/assets/readme/README.md).

</details>

## AI agents and the headless API

The page is also an interface for software. Both entry points run the same jobs as the interface, in the page, on the same engines; nothing is uploaded and there is no HTTP endpoint.

- **Headless browser API: `window.picforge`.** Scripts and browser-driving agents pass `File` objects and get `Blob` outputs back. `operations` describes what it can do, `run()` performs a job (with progress and cancellation) and `inspect()` reads what a camera recorded.

  ```js
  const { outputs } = await window.picforge.run({
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  });
  // outputs: [{ role, name, blob, width?, height? }]
  ```

- **WebMCP: `document.modelContext`.** Where the browser offers it, PicForge registers eight tools (`picforge_list`, `picforge_configure`, `picforge_set_item`, `picforge_wait`, `picforge_inspect`, `picforge_download`, `picforge_retry`, `picforge_remove`) that let a browser-native agent drive the inbox. A tool call carries JSON, not files, so the tools act on the items you added.

With an empty inbox, the **Agent API** button in the footer opens an in-page guide that detects both entry points in your browser, lists the tools and operations, and has a copyable example. The full contract (operations, settings, outcomes, error codes) is in [docs/headless-api.md](docs/headless-api.md).

## How files are processed

Everything runs locally. No account, media upload, processing server or API key is needed. PicForge has no telemetry; the browser downloads the app and the engines it needs.

| Path    | Processing                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Images  | Compat normally decodes and resizes the original Blob inside its encoding Worker with `createImageBitmap` and OffscreenCanvas, then encodes with `@jsquash/*`. SVG and unsupported Worker decoding use the main-thread Canvas fallback.                                                                                                                                                                    |
| Android | Validate the embedded MP4 structure, then split the original file into JPG and MP4 byte ranges.                                                                                                                                                                                                                                                                                                            |
| iOS     | Pair by Apple's Live Photo identifier, otherwise matching filenames. HEIC is decoded by the browser where the result can be verified (Safari), otherwise by libheif; supported colour profiles convert to sRGB before MozJPEG encoding. Eligible source-timed video uses WebCodecs, with FFmpeg for PCM audio and as the fallback for unsupported or failed video conversion; explicit 30 fps uses FFmpeg. |

Results stay in browser memory until you download them. **Reloading or closing the page clears files and results.**

## Before you start

- **Live Photo pairing checks Apple's identifier when both files contain it**; files without it are paired by filename only. Keep the originals: exports are sharing derivatives, not an archive of HEIC HDR, metadata or auxiliary images. Supported HEIC colour profiles convert to sRGB; LUT-only RGB profiles are embedded in the JPEG.
- **Browser support varies.** Image decoding and video preview depend on the browser and codec. An extracted video can still be downloaded if it cannot play in the preview. Large files may hit memory or size limits.
- **Offline use needs a first load.** The app can work from its cache; conversion engines must also have loaded and cached successfully. Your first conversion may need a connection.

The interface supports English, Simplified Chinese, Traditional Chinese, Japanese and Korean, with light and dark themes. Language and theme follow your browser/system until you choose otherwise.

## Run locally

Requires **Node.js 22.13+ (22.x) / 24+** and **pnpm 11.8.x**.

The pinned HEIC module and WASM are included as [versioned static assets](docs/heif-build.md). Normal development and CI do not need Emscripten or a separate codec build.

```sh
git clone https://github.com/DejavuMoe/PicForge.git
cd PicForge
pnpm install
pnpm dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173). Use `pnpm build` to build and `pnpm preview` to preview. Dev/build prepare the self-hosted codecs under `/wasm/`; the build also generates the service worker's asset list.

## Under the hood

| Part | Stack |
| --- | --- |
| Interface | React 19, TypeScript, Vite 8, plain CSS, Hanken Grotesk Variable |
| Translation | i18next (five locales) |
| Processing layer | `packages/core`: `createSession` (queue, priority, retries, cancellation) and `runJob` (one JSON job → outputs) |
| Media | Canvas, Web Workers, WebCodecs, WebAssembly, `@jsquash/*`, libheif, FFmpeg |
| Downloads and offline use | JSZip, Service Worker |

`packages/app` contains the inbox interface, `packages/core` the framework-free processing layer (jobs, scheduling, Motion/Live Photo and animation pipelines), `packages/worker` the image pipeline and Workers, and `packages/codecs` the encoder adapters and settings. Compression uses the **Compat** engine.

For changes, run:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:heif
pnpm test:build
pnpm build
```

See the [documentation index](docs/README.md), [architecture](docs/architecture.md), [headless API](docs/headless-api.md), [validation guide](docs/validation.md) and [screenshot provenance](docs/assets/readme/README.md). Playwright WebKit results do not establish real Safari or iPhone support.

Bug reports and patches are welcome. Include the browser, reproduction steps and relevant format/settings. Please keep private photos out of issues and commits; a non-personal reproducer is best.

## License

App code is [MIT](LICENSE). Media components have their own licenses, including [GPL FFmpeg](packages/app/public/licenses/FFmpeg-GPL-2.0.txt) and [LGPL libheif](packages/app/public/licenses/libheif-LGPL-3.0.txt). See [NOTICE.txt](packages/app/public/licenses/NOTICE.txt) for component credits, including MotionFlow.

If you distribute codec binaries, you must also meet their corresponding-source obligations. The app's MIT license does not replace those licenses.
