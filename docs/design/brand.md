# PicForge identity

The mark is a lowercase p: a stem and a ring, with a dot at the ring's centre. The ring is the concentric circle of a live picture and the dot is the result. The [SVG master](../../packages/app/src/assets/logo.svg) has three filled paths on a 64-unit grid (stem, ring, dot), in ink `#1c1b19` with the dot in lime. `pnpm assets:brand` derives every export from it.

The favicon and install icons use an ink tile with a paper `#f2f1ed` p and the interface lime `#d2f94a`. On a light ground that lime is too pale, so marks on paper use `#a8d400`. The header draws the same three paths inline (`Mark` in `inbox/Chrome.tsx`) so it follows the theme. The export pack also has one-colour ink/white marks and light/dark lockups.

The palette constants at the top of `packages/app/scripts/generate-brand-assets.py` mirror `packages/app/src/inbox/inbox.css`; change both together.

## Assets

| Purpose | Files | Size |
| --- | --- | --- |
| Symbol | [Two-tone SVG](../../packages/app/public/brand/logo.svg), [on dark](../../packages/app/public/brand/logo-on-dark.svg), [ink](../../packages/app/public/brand/logo-black.svg), [white](../../packages/app/public/brand/logo-white.svg), [PNG](../../packages/app/public/brand/logo-512.png) | Scalable / 512×512 PNG |
| Header | [Tile SVG](../../packages/app/src/assets/logo-tile.svg), bundled and precached by Vite | 64×64 |
| Horizontal lockup | [Light SVG](../../packages/app/public/brand/logo-lockup.svg), [dark SVG](../../packages/app/public/brand/logo-lockup-white.svg), [PNG](../../packages/app/public/brand/logo-lockup.png) | 512×128 SVG / 1024×256 PNG |
| Favicon | SVG, ICO and 16/32/48 px PNGs in `packages/app/public/` | ICO contains all three raster sizes |
| Apple Web Clip | [PNG](../../packages/app/public/apple-touch-icon.png) | 180×180 |
| PWA | `pwa-192.png`, `pwa-512.png` | 192×192 / 512×512, purpose `any` |
| Maskable PWA | [PNG](../../packages/app/public/pwa-maskable-512.png), [SVG](../../packages/app/public/pwa-icon.svg) | 512×512, purpose `maskable` |
| Open Graph | [PNG](../../packages/app/public/og-image.png), [vector source](social-card.svg) | 1200×630, paper background |
| Twitter card | [PNG](../../packages/app/public/twitter-card.png), [vector source](twitter-card.svg) | 1200×600, dark background |

`/og-image.jpg` serves a JPEG copy of the Open Graph artwork. Lockup and card text uses outlined IBM Plex Sans 1.1.0, so the final artwork does not depend on a font download. Titles end in a small lime square.

## Integration contract

- Static HTML includes matching Open Graph dimensions, MIME type and alt text, plus the separate Twitter `summary_large_image` card. Social image URLs are absolute HTTPS URLs on `picforge.de`; JSON-LD refers to the app icon and repository.
- SVG favicon uses `?v=ring`, with PNG/ICO fallbacks and a separate 180 px Apple icon. The token names the design system the current artwork was exported from; change it in `index.html` and in the `sw.js` shell list together whenever the artwork is regenerated, so caches holding the old bytes are bypassed.
- The manifest separates ordinary icons from opaque maskable icons. Keep the mark inside the central safe circle with radius 40% of the image width; verify circle and squircle crops.
- The service-worker shell includes the linked icons and both share cards. Normal builds consume committed assets.

## Authoring and checks

Run `pnpm assets:brand` with Python 3, `rsvg-convert` (`librsvg2-bin`), `pango-view` (`pango1.0-tools`), ImageMagick and IBM Plex Sans Regular/Medium/SemiBold installed as OTF/TTF. Pango can silently substitute a font when supplied WOFF files; if necessary, use fontTools to convert `@ibm/plex-sans@1.1.0` `fonts/complete/woff` files. These are explicit authoring dependencies, not application build dependencies.

The command regenerates icons, lockups, outlined card SVGs, raster exports and the [size/hash manifest](brand-assets.json). Check two consecutive exports for byte equality, inspect 16/32/48 px icons on light/dark surfaces and install masks, then run the relevant checks in the [validation guide](../validation.md).

The checks that decoded the icons and tested mask safe areas went with the removed browser harness; inspect regenerated icons by eye until they are rewritten.

The mark was drawn for this project as plain geometry. IBM Plex retains its [SIL OFL notice](../../packages/app/public/licenses/IBM-Plex-OFL-1.1.txt); preserve the application's [component credits](../../packages/app/public/licenses/NOTICE.txt).
