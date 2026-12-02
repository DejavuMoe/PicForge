# Highlighter visual foundations

PicForge opens directly in image compression. All three tools share their import prompt, square grid,
in-place detail, desktop panel and phone drawer. [UI_DESIGN.md](../UI_DESIGN.md) maps the interfaces.

The shared structure follows the task: import, inspect the batch, inspect an item, download. Settings
and result content vary with the tool; navigation and action positions remain stable. Android has no
quality settings because it extracts bytes. iOS has pairing and conversion settings. Compression has
quality comparison and per-image overrides. Sharing a shell does not erase these differences.

## Colour and hierarchy

Warm paper and neutral ink, with fluorescent yellow-green fill for the primary action and byte-savings
badges. The fill always carries dark ink in either theme. Progress, selection and focus use neutral ink;
failures and larger results use alert red. No decorative animation, gradients, glows or accent bars.
The photo itself is the content; no production sample imagery or artwork is added.

| Role               | Light                 | Dark                  |
| ------------------ | --------------------- | --------------------- |
| Canvas             | `#f4f4ee`             | `#171814`             |
| Surface            | `#ffffff`             | `#20211d`             |
| Ink                | `#20211b`             | `#f2f3e9`             |
| Secondary ink      | `#505147`             | `#cdcec1`             |
| Muted ink          | `#66685d`             | `#a6a89b`             |
| Accent fill / text | `#d2f94a` / `#20250d` | `#d2f94a` / `#20250d` |
| Alert              | `#c2321f`             | `#ff7a68`             |

[tokens.css](../../packages/app/src/styles/tokens.css) is authoritative;
[design-tokens.json](design-tokens.json) mirrors it. Existing token names alias a small value set so the
media components can share the foundations without a separate palette.

## Type and geometry

- Hanken Grotesk Variable, self-hosted; system CJK faces, tabular numerals. Five sizes: 12, 14, 16, 24,
  40 px. The 40 px step is for result figures. CJK tracking stays zero.
- Controls: 36 px on desktop, 44 px for primary actions and coarse/phone input. Neighbouring range and
  number controls share the same height. Switches retain a compact track inside a full-size hit target.
- Corners: 6 px controls, 12 px image/surface corners, round badges. Nested corners subtract the inset,
  with a 4 px minimum; menus use 12/6 and image-overlay actions use 12/8/4.
- Spacing: 4 px grid; main insets 24 px desktop and 12 px phone. Grid gaps 16 px desktop, 8 px phone.
- Square tiles use centred `object-fit: cover`; detail shows the whole image. Tile metadata stays below
  pixels. Desktop names retain the first part and final 12 characters; the full name remains accessible.
- Desktop panel width 336 px. Below 768 px it becomes a click-expanded bottom drawer, max 80% of the
  workspace, with its own scroll. No gesture framework or virtual-list dependency.
- 150 ms state feedback; reduced motion suppresses it. `content-visibility` and lazy images bound large
  batch rendering without changing processing or memory limits.

## Component map

`Workspace` and `ImportPrompt` own the shared entry and batch layout. `Grid`/`Tile`/`FileName`, `Panel`
and `Detail` serve all three tools. `CompressionPanel` and `MotionPanel` supply the tool-specific
settings/actions; `Preview` and `OutputPreview` supply their results. `useImageNavigation` handles
detail history for all tools. No parallel card/dock/modal layout is maintained.

The header uses the existing folded-P identity with the current token colours. Exported favicons,
application icons and sharing cards still use the previous palette; regenerate them after the shared
layout review, before release. Preserve their roles, sizes, source and license obligations.
