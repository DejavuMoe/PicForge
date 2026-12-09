# Validation

Run checks against the checkout being changed. A package version, an available
test command or a Playwright browser does not prove deployment or device support.
Write reports, screenshots, generated media and benchmark output outside the source
tree. Keep the approved [camera fixtures](../sample/README.md) byte-for-byte intact.

## Environment and core checks

Use Node `^22.13.0 || >=24.0.0` and pnpm 11.8.0. Native `ffmpeg`/`ffprobe` must be
available for media-related tests. Ordinary builds consume the versioned HEIC
assets and require neither Emscripten nor a codec download.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm test:heif
pnpm test:build
pnpm typecheck
pnpm build
node scripts/verify-site-output.mjs packages/app/dist
```

On this Windows workstation, edit source and perform Git operations in Windows.
Use the disposable Linux build mirror for Linux dependencies, builds and tests:

```powershell
linux-task.ps1 -Mode build -Project 'D:\Forgejo\PicForge' -Command 'pnpm install --frozen-lockfile && pnpm lint && pnpm test && pnpm test:build && pnpm typecheck && pnpm build && node scripts/verify-site-output.mjs packages/app/dist'
pnpm test:heif
```

Run `test:heif` in the canonical Windows checkout: its Git-attribute checks require
`.git`, which the Linux build mirror intentionally lacks. Do not run concurrent
build-mode jobs against the same project or copy `.git` into the mirror.

## Choose checks for the change

| Change | Relevant checks |
| --- | --- |
| Documentation only | Local links, referenced commands/files, JSON syntax and `git diff --check` |
| Processing, settings or scheduling | Affected unit tests; lint, unit tests, typecheck and build at a coherent implementation boundary |
| UI | `pnpm test:ui` against a served build, plus screenshots at desktop and 390 px, in the affected locales and themes, with keyboard focus checked |
| Media or shared Worker/FFmpeg runtime | Browser/media acceptance and the affected cancellation, timing or geometry cases |
| Vite, WASM, SW or headers | Dev/production loading, HTTP 304 and cached offline operation |
| Engine performance or default selection | [Same-host measurement](performance/README.md) plus semantic and real-application checks |

Reuse a current build and supported subsets when possible. Expand coverage for a
failure, unresolved risk, dependency change or release decision. Do not run heavy
tests alongside benchmarks or interpret a retry as erasing an unexplained failure.

## Browser and camera acceptance

```sh
pnpm build && pnpm preview          # serve a production build (or use pnpm dev)
PICFORGE_UI_URL=http://127.0.0.1:4173 pnpm test:ui
```

`pnpm test:ui` runs two scripts, both against a served build or the dev server
(`PICFORGE_UI_URL`, default `http://127.0.0.1:5173`; `PICFORGE_UI_EXECUTABLE`
selects an installed Chromium-compatible browser):

- `scripts/ui-inbox-check.mjs` drives the inbox: adding files, the key sizes, batch
  and per-image format, longest side, the size limit, cancel/retry and how the Cancel
  and unavailable keys look, the camera fixtures, camera details, saving to a folder,
  the dark theme, 390 px in five languages, touch (targets of 38 px or more, and a
  choice that leaves the keys under the finger where they are) and, on a production
  build, files opened with or shared to the app and offline use. It fails on any layout shift without a preceding user input
  (`PICFORGE_SHIFTS=1` prints each one). `PICFORGE_QA_OUTPUT` selects an external
  directory for its screenshots; look at them for visual work.
- `scripts/headless-check.mjs` checks `window.picforge` ([contract](headless-api.md)):
  discovery, compression, error classes, cancellation and real camera-fixture jobs.

Provide `PICFORGE_SAMPLE_ANDROID`, `PICFORGE_SAMPLE_IOS_HEIC` and
`PICFORGE_SAMPLE_IOS_MOV` as described in [sample/README.md](../sample/README.md)
to exercise camera conversion; without them those steps are skipped. The real-sample
checks need ImageMagick/LCMS and a recent native ffprobe with frame-cropping
support. Frame counts, PTS and colour tags are not yet asserted against ffprobe by
the inbox checks (see the [roadmap](roadmap.md)); compare them by hand when the
video path changes. Generated signals test processing contracts; they do not cover
every camera container or colour profile.

Use [animation checks](animation-pipeline.md#验证入口) (`pnpm test:animation`) for
GIF/APNG frame semantics.

Linux Playwright browsers have no HEIC decoder, so acceptance exercises the libheif
fallback there; the browser HEIC decode needs real Safari. Each converted still logs
`[PicForge] HEIC still` at debug level with the decoder, any rejection reason and
decode/encode times. For an A/B check on one device, set
`localStorage['picforge.heicDecoder'] = 'libheif'` to skip the browser decoder.

Each video logs `[PicForge] Live Photo video` at debug level with the engine,
latency mode, any stall and the time; failed jobs log a warning with the error.

WebCodecs availability depends on the actual browser, hardware and source codecs.
Check the path that ran and its fallback rather than inferring hardware acceleration
from an API name. Playback, audio/video sync and colour on real Safari/iPhone and
low-memory devices require tests on those devices; Playwright WebKit alone is
insufficient. Offline assertions are harness/browser-specific, not a blanket
guarantee for every browser or a never-loaded engine.

The stale-HEIF rejection prompt in Firefox and Linux WebKit's first preview of an
audio-bearing WebCodecs output have no automated check in the inbox harness. They
remain verification gaps until covered or checked by hand on the target runtime; a
standalone successful conversion is insufficient.

## CI and publication

[test.yml](../.woodpecker/test.yml) runs on `master` pushes on the `oracle-toronto`
agent. It installs with the frozen lockfile, runs the core gates, verifies site output
and executes `sh scripts/test-publish-site.sh packages/app/dist`.
[publish.yml](../.woodpecker/publish.yml) runs after it succeeds, on the web host: it
installs from the same lockfile, builds, verifies the output and publishes that
`dist/` in its final step, the only one mounting `/deploy`. The two agents share no
workspace, so the gates and the publication use separate builds of one commit.

The publishing test uses a temporary destination. Actual publication uses
`scripts/publish-site.sh` with directory constraints, checksums, locking, stale-run
rejection and an atomic switch. Preserve production concurrency of one. Repository
configuration and local checks do not establish the state of a remote CI run, HTTP
headers or deployment; verify those at the actual revision when releasing.
