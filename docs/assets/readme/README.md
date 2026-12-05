# README screenshots

Each of the five READMEs uses three browser captures of the current inbox, per language (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`): `board-*.jpg`, `detail-*.jpg` and `empty-dark-*.jpg`. They are application screenshots using generated, non-personal media, not interface mockups or camera compatibility tests.

## Capture contract

- Use a local production build served over loopback in a fresh browser context, 1440 × 900 at device scale 1, with the browser language set to the one being captured. The Service Worker is blocked so the capture does not depend on a cache.
- Capture JPEG directly at quality 92. Do not composite, retouch or change application state outside its UI. The root's `scrollbar-gutter: stable` is overridden to `auto` so the page matches platforms with overlay scrollbars; otherwise a headless browser reserves a gutter and the margins are asymmetric.
- Use generated, non-personal images kept outside the repository; the app ships no sample media and the camera fixtures in `sample/` never appear in screenshots.

| File | View |
| --- | --- |
| `board-<lang>.jpg` | Light theme. Ten items processed with the default settings (JPEG, quality 75, original size): nine generated scenery images and one Motion Photo, each with its saving or "Not re-encoded", the header summary and the floating dock. |
| `detail-<lang>.jpg` | Light theme, dialog open on the first item: split comparison with the chevron divider, stage `Original` / `Result` tags, Fit/100% switch, the saving meter, the format switcher and the output card. |
| `empty-dark-<lang>.jpg` | Dark theme, empty inbox: the drop stage with its viewfinder corners and dot matrix, the primary action, format chips and the footer with the version, the `Agent API` button and the V.PS mark. |

The generated artwork is drawn on an HTML canvas (layered dunes, an alpine lake, a still life of solids by an arched window and a dusk coast, plus crops and colour grades of them) with a light film grain, saved as JPEG at up to 3200 × 2133 px, and kept in a temporary directory. The board's Motion Photo is the dusk coast composed with `picforge.run` (`motion.compose`) from a 1200 × 800, 90-frame, three-second H.264 slow zoom of the same image made with FFmpeg. Displayed sizes are actual results for those inputs, not benchmark claims.

## Refreshing

1. Build (`pnpm build`), serve `packages/app/dist` on loopback and create a fresh browser context per language.
2. Add the generated files through the real file input and wait until every card has an outcome and its picture has decoded.
3. Move the pointer away from controls and capture the board; open the first item, wait for the comparison and capture it; capture the empty inbox in a dark-scheme context.
4. Inspect text, media, controls, footer and console errors before selecting images.
5. Keep raw captures, source images and fixtures temporary. Copy only the 15 selected JPEGs here; verify local links and the rendered READMEs.

Screenshots illustrate the interface. Use the [validation guide](../../validation.md) for browser, media and release acceptance.
