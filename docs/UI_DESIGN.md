# PicForge interface

All three tools use the [Highlighter foundations](design/gallery.md), one import prompt and one
workspace structure: a square batch grid, in-place detail and a desktop panel / phone drawer.
Theme follows the system until explicitly chosen.

## Entry and navigation

Opening the app, an unknown tool URL or the former home URL enters image compression. There is no
landing page. The header exposes the three tools; phone preferences contain the five language names,
theme toggle and GitHub link. Visited tool queues remain mounted across tool switches and browser
history. Reloading clears files and results.

Empty tools share the same title scale, import action, hint area and status-line footer. Only the task
description and supported inputs differ. Format labels wrap as whole items. The footer remains in the
same place when switching tools; short screens scroll instead of clipping the import action.

Files dropped anywhere are classified by `utils/routeFiles.ts`: HEIC/HEIF/MOV/MP4 go to Live Photo,
JPEGs declaring a motion photo go to Motion Photo, and other supported images go to compression.
The tool receiving the most files opens, with a brief routing notice. A file picker targets its own
tool. Clipboard image import remains active only in compression.

## Image compression

- **Empty state:** import instruction, Choose files and supported formats. The status-line footer
  retains copyright, local processing/version and sponsorship.
- **Batch:** equal square crops, a middle-truncated filename and original/result bytes with a signed
  change. Add is in the heading. Pictures never shrink to represent savings. Queued/cancelled files
  are dimmed; processing has a neutral progress line; failure and larger results use alert colour.
- **Desktop:** the grid or opened image occupies the left; the 336 px right panel describes either the
  batch or that image. Preset, format, quality, resize and advanced settings share this one location.
  The primary download remains at the panel bottom while settings scroll.
- **Phones:** three grid columns, captions limited to result bytes and change. The bottom summary
  toggles a settings drawer capped at 80% of the workspace. Closed content is removed from keyboard
  navigation. Escape closes an expanded drawer before leaving detail. Targets are at least 44 px.
- **Detail:** opens in place, with Back, filename, previous/next and the existing Original / Split /
  Side by side / Result views. Arrow keys step through files except while editing controls. Escape
  and browser Back return to the grid and restore focus. Next/previous replace the detail history
  entry. Fit zoom keeps full pixels visible above the phone drawer; zoom and fullscreen remain available.
- **Settings ownership:** the detail panel shows the effective settings, disabled while inherited.
  Enabling Own settings creates a complete snapshot. Global changes and reset preserve custom files.
- **Recovery/export:** Cancel and Retry use the existing task/epoch logic. Only current results can be
  downloaded; one result downloads directly, several download as ZIP with `picforge-manifest.json`.
  Failures and cancellations remain visible; clearing the queue requires confirmation.

## Media tools

Motion/Live Photo use the same grid, Add position, detail Back/pager and panel/drawer as compression.
The panel explicitly describes batch actions: start, cancel, retry unfinished files and download results.
Settings apply to the batch and lock once processing starts or results exist; clear the batch before
adding new inputs. Android preserves original JPG/MP4 bytes and has no artificial quality controls.
iOS exposes its video preset, frame rate, JPEG quality, audio and pairing help. Individual JPG/MP4
downloads accompany their previews; the panel exports all completed pairs as a ZIP.

The photo strip follows the rendered image and reports output dimensions; the video dock follows the
visible video. Undecodable video uses the still fallback and keeps its download. See
[QA_CHECKLIST.md](QA_CHECKLIST.md) for media geometry and playback checks.

## Controls

Five type sizes (12/14/16/24/40), 36 px desktop and 44 px primary/touch controls. Lime is a fill beneath
dark ink for primary actions and savings; it is never small text on paper. Neutral ink carries progress,
focus and selection. Use shared themed selects, numeric draft/commit controls and dialogs. Hanken
Grotesk is self-hosted with its OFL notice; numerals are tabular. All five locales share message keys.

Run `node scripts/ui-tools-check.mjs` against the dev server for shared entry geometry and actual
media import/download/player checks; it uses the approved camera fixtures from `sample/`.
Run `node scripts/ui-compression-check.mjs` for the compressor's settings and interaction checks.
The old `ui-check.mjs` still uses removed workbench selectors and is not current acceptance evidence.
Camera conversion, production offline behavior and real Safari/iPhone qualification are separate gates.
