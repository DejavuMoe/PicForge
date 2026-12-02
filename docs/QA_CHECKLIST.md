# PicForge QA Checklist

This checklist captures the main manual and browser-based checks for each release or UI/UX pass.

## Core Flow

- Empty state shows the drop zone and accepts click, drag-and-drop, and paste. Dropping a folder adds its supported images (including subfolders).
- File queue stays usable with 1, 10, 50, and 100 images.
- Processing continues when one image fails, and failed images can be retried.
- Global settings changes reprocess global files without overwriting custom image snapshots.
- Custom image settings show a visible custom marker and can be restored to global settings.

## Preview

- Slider, side-by-side, and single-image modes render non-empty images. One view switch selects Original, Result, split or two-up; comparisons stay disabled until a result exists.
- At fit zoom, registration marks and the ORIGINAL/RESULT labels (with sizes and signed change) sit in the mat, outside the pixels; when zoomed, the marks hide and labels become corner chips.
- In slider mode, the divider stays aligned with the real split boundary at fit zoom and after pan/zoom.
- In slider mode, dragging near the divider still adjusts the split when the image is zoomed in.
- Side-by-side labels, toolbar, metadata badges, and divider do not scale with image zoom.
- Press-and-hold zoom focuses the clicked image point, dragging pans while pressed, and release returns to fit.
- Resized images show original and output dimensions clearly without floating mini-image overlays.
- Mobile preview has reachable back, previous, next, mode, and zoom controls with 44px targets.
- Fullscreen keeps the preview controls available; zoom does not scale UI labels.
- Preview tools do not obscure image pixels; no decorative filter reaches media.
- PNG disables the ineffective quality control and explains lossless output.
- Result summaries use actual sizes and distinguish larger files from savings. Row size bars, the detail figures and batch totals agree with the downloaded bytes.

## Export

- Current-image download uses the effective global or custom output format extension.
- ZIP export includes all completed images, unique duplicate names, and `picforge-manifest.json`.
- Manifest records app version, generated timestamp, source id, original/output names, settings mode, settings hash, dimensions, sizes, and compression ratio.

## Performance

- Large images are rejected with a clear error before decode when above configured safety limits.
- Batch processing does not permanently stall after a worker error, timeout, cancel, or retry.
- Object URLs are revoked when files are removed, results are replaced, settings trigger reprocessing, or the queue is cleared.
- Initial load does not include ZIP generation libraries until the user downloads.

## Visual System

- Media uses a neutral stage in both themes. Compression thumbnails are equal square crops; full pixels remain visible in detail.
- Lime fills primary actions and savings badges beneath dark ink. Neutral ink carries progress, selected tools and focus.
- Figures (sizes, dimensions, percentages, times) are real values with tabular numerals; nothing illustrative is presented as a measurement.
- Locked Live Photo settings remain legible (dashed control lines, ink-3 labels).
- A video that loads metadata without a frame size (undecodable track) shows the still, the unavailable note and a working download.

## Responsive And Accessibility

- Layout is usable at 320x844, 375x667, 390x844, 768x1024, 1280x720, and 1440x900.
- On phones, all three tools remain in the header; language/theme/GitHub live in Preferences.
- Shared language/tool/resize-method comboboxes have themed popups and support keyboard and touch input, including a trigger that must first scroll into view.
- Format is a radio rail: arrow keys move focus and selection together; presets show their recipe and mark the one matching the current settings.
- Numeric fields accept empty drafts, commit on blur/Enter, and restore on Escape.
- System theme changes and disabled local storage do not break the page.
- File selection and row actions are separate buttons; keyboard focus remains visible.
- Keyboard can focus the drop zone, file rows, toolbar controls, preview controls, and download actions.
- Status updates are announced through a polite live region.
- Text does not overflow buttons, rows, panels, or the status bar in English, Simplified Chinese, Traditional Chinese, Japanese, and Korean.
- CJK/Japanese/Korean text renders without missing glyphs or awkward fallback metrics.

## PWA And Offline

- Production build registers `/sw.js`.
- App installs with the PicForge name and icon.
- After the first online load, refresh works offline.
- With a newer build deployed, an open page keeps working (including tools not yet opened) until "Refresh" is chosen; the prompt then activates the update and reloads once. Cached FFmpeg/HEIF engines survive the update.
- WASM and built assets are served from cache when offline; only the two Hanken Grotesk WOFF2 subsets (Latin, Latin Extended) are precached.
- Activation retains the previous app shell's hashed modules for one generation and supported engine-version caches, and removes older/unneeded PicForge caches.
- A service worker version change shows the in-app new-version refresh prompt.

## Motion Preferences

- With reduced motion enabled, skeletons, spinners, progress stripes, and transitions do not animate continuously.

## Toolbox

- Run `pnpm test` and `pnpm test:browser` (when test media is supplied).
- Android exports reconstruct source bytes; no HEIC/FFmpeg engine loads for extraction.
- Apple pairing handles lone files and duplicate basenames explicitly; identifier mismatches are flagged, renamed halves with one shared identifier pair, and `.AAE` sidecars appear as separate unsupported rows without blocking their pair.
- Matrix/TRC ICC or supported nclx HEIC exports match an sRGB reference in a colour-managed viewer. LUT-only RGB profiles remain embedded in the JPEG; do not expect every export to be profile-free sRGB.
- Check clean aperture, orientation, primary track, audio and per-frame PTS in the actual WASM output.
- On Safari, confirm the logged HEIC decoder and compare its JPEG with the libheif result (`picforge.heicDecoder`) for orientation, size and colour.
- Cancel/retry retains completed results; ZIP members equal individual downloads.
- Unsupported native video playback shows a static fallback and download message.
- Offline reload after successful engine caching can process media again.
- Recheck original image compression and both narrow/wide viewport layouts.
- Check conversion output and native playback separately. Linux Playwright WebKit may delay the first audio/video preview; verify decoded frames and audio after the player's bounded metadata reload recovery.
- Follow the [validation guide](validation.md) for media fixtures and browser acceptance. Playwright WebKit does not establish real Safari or iPhone support.

## Current UI automation

Run `node scripts/ui-tools-check.mjs` against the dev server for cross-tool entry geometry, footer
visibility and real approved Android/iOS fixture flows. Its output checks cover downloads, ZIP member
equality, detail history/focus, responsive player strips and tool-switch playback cleanup.

Run `node scripts/ui-compression-check.mjs` against the dev server. Set `PICFORGE_UI_URL` and, when
needed, `PICFORGE_UI_EXECUTABLE` to an installed Chromium executable. This gate uses dev source
imports to construct synthetic terminal/large-batch states; it is not a production/offline test.
It also exercises real encoding, downloads/ZIP manifest, cancellation/retry, keyboard/history and
settings ownership. Screenshots, reports and exports stay temporary.

The older `scripts/ui-check.mjs` targets removed workbench selectors. Its group commands below describe
retained regression intentions and fixture contracts, not currently executable acceptance evidence.
Retain its broader playback regression intentions; do not treat it as a current passing gate.

## Detail regression checks

- Compression square tiles share widths, caption baselines and crop alignment in all five locales.
- Compression retains 24 px desktop and 12 px phone insets. Three phone columns fit without horizontal scrolling; opening detail shows the full source above the closed drawer.
- Quality and percentage sliders align with their number fields in enabled and disabled states. No rectangular input background appears behind a disabled track. Fill follows the thumb center at both endpoints and between them.
- Open/close Advanced settings at 1160×571 and 1576×828; fields and preset selectors retain width when a scrollbar appears. Verify the same behavior on tablet/mobile and with a selected result/download footer.
- Closed selects show the application's chevron and deliberate hover/focus/disabled states. Number controls do not reveal browser-specific spinner buttons on hover.
- The language picker contains exactly five languages and no automatic option. Initial browser detection still works; explicitly choosing the current language persists that choice.
- Enter commits and Escape cancels numeric drafts without losing focus. Tab continues to the next control.
- Touch/non-hover inputs do not receive sticky desktop hover decoration, and keyboard focus is still visible.
- Run `PICFORGE_UI_GROUPS=details,usability node scripts/ui-check.mjs` for these targeted regressions; results include measured column/disclosure drift.
- `PICFORGE_UI_GROUPS=ledger` checks the batch ledger in the Live Photo and compression tools at 1301/820/390/320 px in all five locales: status centred on the action beside it, unbroken text actions, no overflow.

## Complete controls and footer review

- Open every selector on compression/Android/iOS, including advanced options and fullscreen zoom. Verify actual popup colors, bounds, keyboard search/arrows/Escape/Tab and disabled behavior.
- Click and drag the compression comparison, then move away: neither the image nor its handle retains a focus frame. Keyboard arrows show focus on the handle only.
- All tools have one GitHub icon in the desktop header or phone preferences. Empty tools retain copyright and Riven Cloud; desktop aligns them to opposite sides, mobile stacks and centers them.
- No native select, title tooltip or video control UI appears in the web page. Verify app hints and synthetic-video play/pause/seek/mute/hidden-tool pause, or a clear fallback with a valid download.
- Use `PICFORGE_UI_GROUPS=controls,video` with `PICFORGE_UI_VIDEO` pointing to a temporary synthetic MP4. Do not infer video qualification from a UI-only run.
- In both media tools, check portrait/landscape results at desktop, tall desktop, tablet and 320/390 px widths. The dock must match the **visible video** on both sides and sit directly below the picture, not span its enclosing pane. Narrow players give the timer its own row; measure rendered text, not only the text container. Paired visible media and downloads align, including small inputs that must not upscale.
- The photo strip follows the photo's edges, displays its actual output dimensions and matches the paired video dock height on desktop. Test its fullscreen button by keyboard, keep controls reachable in fullscreen, and check restoration on exit. Photo-only results and 320/390 px phone layouts retain this behavior; use the `photo` group without video fixtures.
- Check sub-second completion, continuous playback, paused scrubbing, dragging during playback, keyboard endpoints and switching tools while playing. Delayed video events must not overwrite the dragged thumb. Hidden tools stop playback and timeline updates.
- Use `PICFORGE_UI_GROUPS=ranges` for shared enabled/disabled range geometry and `PICFORGE_UI_GROUPS=player` with `PICFORGE_PLAYER_FIXTURES` for the temporary pairs below.

## Playback fixture contract

Set `PICFORGE_PLAYER_FIXTURES` to an absolute prefix outside the repository. The `player` group reads `<prefix>-portrait.jpg`, `<prefix>-portrait.mp4`, `<prefix>-landscape.jpg` and `<prefix>-landscape.mp4`. Use matching still/video dimensions with H.264 video: portrait 320×426 for 0.8 seconds and landscape 480×320 for two seconds. The portrait duration is required for the tenths-of-a-second and completion checks. Keep these generated fixtures temporary; the test imports them into both media tools through normal controls.
