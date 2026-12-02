# Rewrite roadmap

PicForge is being rewritten towards 1.0 directly on `master`. Every push to
`master` publishes through Woodpecker, so each commit must leave the site
working: land the rewrite in steps that pass the CI gates, and keep the previous
interface usable until its replacement is complete. The baseline is commit
`3992046`.

This file records decisions and deferred items only. Remove a section when the
code and the other documents describe its outcome.

## Decisions

- **Approach.** Rewrite the interface completely. Extract a framework-free
  `core`; carry the engines (`motion/`, Compat Worker pool, codecs) over rather
  than rewriting them. Media semantics, fallback, cancellation and memory
  ownership rules in `AGENTS.md` continue to apply.
- **Layers.** `core` takes a JSON job description (inputs, operation, options)
  and yields progress events and output files; it owns scheduling, the resource
  budget, cancellation, epochs and fallback and has no DOM/React dependency.
  `engines` are codec adapters. `app` is one client of `core`.
- **Headless interface.** The in-page API ([`window.picforge`](headless-api.md))
  exists; WebMCP tool registration behind capability detection follows. Both are clients of the same job
  description as the interface. A static site offers no HTTP API.
- **Interface model.** One inbox replaces the three tool tabs: each item offers
  the operations its file type supports, with a default per type.
- **Visual design and brand.** Redesigned from scratch; the name and domain stay.
  The direction is the board: cards on a warm canvas, settings in a floating dock,
  one item in a dialog, lime for the primary action, system fonts. It lives in
  `packages/app/src/inbox/`. The mark is the p and ring of `docs/design/brand.md`.
- **Cross-origin isolation.** Enable COOP/COEP (host headers) to allow threaded
  AVIF/OxiPNG/FFmpeg. Keep single-thread fallbacks; adopt a threaded path only
  after same-host measurement, including iOS memory behaviour.
- **FFmpeg.** Replace the general 31 MB core with a self-built core limited to
  the codecs in use, following the libheif source-build practice. Keep the
  project's own MOV demuxer and MP4 muxer.
- **Storage.** OPFS holds intermediates and outputs instead of in-memory Blobs;
  ZIP export streams.
- **Resize.** Compare a WASM linear-light resizer with the current stepped Canvas
  downscale on the same host and inputs before deciding.
- **Framework and floor.** React stays. Remove `react-icons`, `file-saver` and
  `jszip`. The browser floor is capability-based: module Workers,
  OffscreenCanvas and WASM SIMD; WebCodecs is an enhancement.
- **Compatibility kept.** Five locales, migration of stored settings, redirects
  for existing URLs.
- **Delivery.** Continuous: pushes to `master` publish to production, which is
  also where real-device checks run. Bump the version and `CACHE_VERSION` with
  each user-visible step; 1.0 marks the completed interface.
- **Host.** nginx on the publishing server serves the site behind Cloudflare.
  Its `add_header` lines are repeated per `location` (nginx does not inherit
  them once a location sets its own), so COOP/COEP must be added to every block.

## Features in scope

| Feature | Notes |
| --- | --- |
| Motion Photo synthesis | `motion.compose` in `core` and the headless API joins a JPEG and an MP4; iOS Live Photo → Motion Photo is `live.convert` then `motion.compose`. `live.motion` does both in one job. Open: acceptance in a phone gallery on a real device. One direction only: a web page cannot save a paired Live Photo into the iOS library. |
| Target-size compression | In `core` and the headless API (`targetBytes`), and in the inbox as the size limit. |
| HEIC input for compression | In `core`, the headless API and the inbox. AVIF input already decodes in the browser. |
| Metadata | `core/metadata.ts`: Exif is shown in the inbox and through `picforge.inspect`; `keepMetadata` keeps it, with or without the location, in every output format. Open: ICC description, Live and Motion Photo items. |
| PWA integration | In the inbox: the manifest registers file handlers and a share target (the service worker parks shared files in the `picforge-share` cache and the page takes them out), and results can be written into a chosen folder without overwriting. Checked with stand-ins for the system triggers; open: an installed app on Android and desktop, and `launch_handler` once the inbox is the default. |

## Phases

0. **Baseline.** Baseline commit and this document.
1. **Core.** Done: engines, single-image compression, the job contract, the
   in-page API and the session queue (`core/session.ts`) live in `core`. The
   current interface keeps its own compression scheduler until the unified inbox
   replaces it; that scheduler is not ported.
2. **Parallel tracks**, once the contract is stable:
   - design: directions → choice → design system;
   - platform: isolation and threading measurements, OPFS, slim FFmpeg, resize comparison;
   - features: built and tested in `core` without an interface.
3. **Interface.** The inbox is the interface since 0.40.0 and the previous one was removed in 0.42.0. Documents written for it (`docs/validation.md`, `docs/architecture.md`, `docs/animation-pipeline.md`, `docs/heif-build.md`, `docs/design/brand.md`, the READMEs and their screenshots) still mention `pnpm test:browser`, `scripts/browser-check.mjs` and the three tools in places and are to be brought in line; its media assertions (frame counts, PTS, colour tags against ffprobe) have no replacement yet. What the inbox does: files are classified into images,
   Live Photos and Motion Photos, run through the core session and shown on the
   board with batch format, quality, dimensions (a percentage or a longest side)
   and a size limit, a per-image format, Live Photo to Motion Photo, comparison (a sliding divider, or actual size with the original held), per-card download and remove, Live Photo settings in the dock (target, video preset, frame rate, sound), joining a JPEG + MP4 pair,
   batch retry and downloads, plus language, theme, the update prompt and the
   footer. `scripts/ui-inbox-check.mjs` covers it, offline use included. Still
   open before it becomes the default: whether advanced encoder options return,
   and the removal of the old interface. WebMCP tools are registered where the browser offers `document.modelContext` (an origin trial at the time of writing); they are checked through a stand-in host, not yet with a real agent.
4. **Qualification.** Real devices, regenerated brand assets, 1.0.

## Cross-origin isolation

Production has sent `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` on every response since 2026-12-02;
`self.crossOriginIsolated` is true there and the headless check passes against it.
Development and preview servers do not send them yet, and nothing in the
application uses threads: measuring a threaded codec is the next step.

The first attempt was rolled back within minutes. An isolated page may not start
a Worker whose script response lacks the embedder policy, and Cloudflare was
still serving hashed assets cached before the change. It worked once the cache
was purged in the same step. To avoid a manual purge next time, hashed assets
and engines now carry `Cloudflare-CDN-Cache-Control: public, max-age=86400`: the
edge revalidates with the origin daily, while browsers keep their longer cache.
Any header that every response must carry still needs a purge to take effect at
once.

## Deferred

Recorded so they are not rediscovered; none is scheduled.

- Node CLI / MCP server for the byte-only paths (Motion Photo split and
  synthesis, pairing, WASM encoders). Paths needing WebCodecs or OffscreenCanvas
  do not run in Node.
- JPEG XL output, depending on browser decode support.
- HDR / gain-map preservation; exports remain sRGB web derivatives.
- Video compression, crop/rotate editing, AI upscaling and background removal.
