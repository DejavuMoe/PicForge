# Current UI capabilities and states

Evidence-based inventory of PicForge 0.20.0 as of 2026-11-01 (working tree on
`master`, including the uncommitted "foundry" visual changes). Sources are
production files under `packages/app/src/`. No planned features are listed.

## Users and primary jobs

- Compress, convert and resize a batch of images in the browser, compare the
  result against the original and download files individually or as a ZIP.
- Extract the original still JPG and embedded MP4 from Android Motion Photos
  without re-encoding.
- Convert iOS Live Photos (HEIC + MOV, or either half alone) to JPG + MP4.

## Surfaces

| Surface ID | Route | Purpose | Primary actions | Evidence |
|---|---|---|---|---|
| `home` | `/` (no `?tool`) | Choose a tool; sample compare | open tool, try sample | `landing/Landing.tsx`, `ToolIndex.tsx`, `SampleCompare.tsx` |
| `compression` | `?tool=compression` | Batch image compression | add/paste/drop, select, settings, compare, zoom, retry, cancel, remove, download, ZIP, clear, reset | `workspaces/compression/*` |
| `android` | `?tool=android` | Motion Photo extraction | add/drop, process batch, cancel, retry, download JPG/MP4, ZIP, new batch | `workspaces/motion/*` with `android` |
| `ios` | `?tool=ios` | Live Photo conversion | add/drop, settings, process batch, cancel, retry, download JPG/MP4, ZIP, new batch | `workspaces/motion/*` |
| `shell` | all | Header, tool nav, language, theme, GitHub, footer, update toast, error boundary | switch tool, language, theme, refresh on update | `components/shell/*`, `App.tsx` |

Visited tool workspaces stay mounted so queues survive home/back navigation
(`App.tsx` `visited`). History uses `pushState` on `?tool=`.

## Domain objects and terminology

| Object | User-visible fields | Actions | Rules | Evidence |
|---|---|---|---|---|
| Image file | name, original size, status (Pending / n% / Done / Error / Cancelled), result size, saving % or larger %, output dimensions | select, retry, cancel, remove, download, customize | Original `File` is kept as retry source | `types/index.ts`, `FileRow.tsx` |
| Compression settings | format (JPEG/WebP/PNG/AVIF), quality 0–100, resize (Pixels/Percentage, width, height, percentage, method contain/cover/stretch), advanced per format | edit, preset, reset | Global vs per-image snapshot (`Global`/`Custom`); global edits never overwrite snapshots; presets replace format/quality/advanced and keep resize | `settingsStore.ts`, `presets.ts`, `AdvancedControls.tsx` |
| Presets | Balanced (WebP 75), Web Photo (JPEG 80), Lossless (PNG), High Compression (AVIF 50) | apply | — | `presets.ts`, `en.json presets` |
| Advanced options | JPEG: Progressive, Color sampling, Trellis; WebP: Lossless, Method 0–6, Alpha compression; PNG: Interlace; AVIF: Encoding speed 0–10, Color sampling | toggle/select | Normalised to the active format's keys | `AdvancedControls.tsx` |
| Motion item (Android) | name, Motion Photo, outputs JPG + MP4 | process, retry, download | Bytes preserved; invalid file → error | `motion/media.ts`, `MotionQueue.tsx` |
| Motion item (iOS) | Live Photo pair / Still image / Video only, verified identifier or basename pairing | process, retry, download | Mismatched identifiers and duplicate names are issues before processing | `groupMedia`, `appleIdentifier.ts` |
| iOS settings | Video preset (Balanced · 1920px / Higher quality · 1920px / Smaller files · 1280px), Video frame rate (Preserve source timing / 30), JPEG quality, Keep audio | edit while unlocked | Locked during/after a batch until new batch | `MotionInspector.tsx`, `media.ts` |
| Batch | done/total, processing, failed, ZIP | run, cancel, export, clear | Motion: ≤100 files, ≤1024 MB (Android) / 256 MB (iOS) | `MotionWorkspace.tsx`, `BatchSummary.tsx` |

## State matrix

| Flow | Ready | Loading | Empty | Error | Disabled | Offline | Progress/cancel/retry | Platform |
|---|---|---|---|---|---|---|---|---|
| Compression | auto-processes on add/setting change | "Loading encoder…" | drop sheet "Add images" | per-file error class; animation errors; unsupported browser screen | PNG quality disabled | engines cached after first load | per-file %, cancel all, retry, settings change requeues | phone list/preview navigation |
| Android | process batch | "Loading tool…" | drop sheet | invalidMotion, batchLimit, exportFailed | locked after done | `motion.offline` note | serial, cancel, retry | same |
| iOS | process batch after identifier scan | scanning disables run | drop sheet | ambiguous, mismatch, invalidHeic, tooManyPixels, tooLarge, timeout, engineFailed, videoFailed | settings locked when busy/done | same | serial, cancel, retry unfinished | video preview fallback to still when undecodable |
| Shell | — | lazy tool chunk | — | error boundary reload | — | update toast | — | mobile header select |

## System interfaces

| UI action | Interface | Result | Failure | Source |
|---|---|---|---|---|
| Add images | `useFileStore.addFiles(File[])` | queued `ImageFile` | unsupported toast | `fileStore.ts`, `fileUtils.ts` |
| Auto compress | `useAutoCompress(selectedId)` → router → Compat engine | `result.blob`, `outputMeta` | classified error, runtime auto-retry | `hooks/useAutoCompress.ts` |
| Edit global settings | `useSettingsStore.updateSettings/replaceSettings/resetToDefaults` | global files requeued or restored | — | `settingsStore.ts` |
| Per-image settings | file store custom snapshot | that file requeued | — | `fileStore.ts` |
| Motion process | `processMedia(item, android, settings, signal, onProgress)` | `{ image?, video? }` Blobs | error key string | `motion/processor.ts` |
| Pairing | `groupMedia(files, android, identifiers)`, `readLivePhotoIdentifier` | items with `issue` | ambiguous/mismatch | `motion/media.ts` |
| ZIP | JSZip STORE + `picforge-manifest.json` | download | exportFailed | `MotionWorkspace.tsx`, `BatchSummary.tsx` |

## Interaction and accessibility behavior

- Keyboard/focus: skip link; focus frames shown only for keyboard input
  (`data-pf-input`); number fields apply on blur/Enter, cancel on Escape.
- Pointer/touch: drag-and-drop files and folders, paste anywhere in the active
  compression tool, split-slider drag, zoom, fullscreen.
- Labels: tool heading is an sr-only `h1`; tooltips via `TooltipLayer`.
- Localization: en, zh-CN, zh-TW, ja, ko; tracking zeroed for CJK.

## Platform, viewport, and runtime constraints

- Browser-only, no uploads; not cross-origin isolated; engines lazy and
  self-hosted. Phone layout uses list/preview navigation (`PHONE_QUERY`).

## Content authority currently evidenced

- Domain terminology and all state/error strings: `i18n/locales/en.json`
  (mirrored in four other locales).
- Explicitly approved marketing copy: none beyond existing `entry.*` strings.

## Known unknowns

- Detecting a Motion Photo before processing (needed only if a redesign routes
  files automatically) is not a current interface; `media.ts` validates during
  extraction.
