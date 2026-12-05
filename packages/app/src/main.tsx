import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import latin from '@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2?url';
import latinExtended from '@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-ext-wght-normal.woff2?url';
import './inbox/base.css';
import './i18n';
import { registerServiceWorker } from './registerServiceWorker';
import { ThemeProvider, applyInitialTheme } from './contexts/ThemeContext';
import { installHeadlessApi } from './headless';
import Inbox from './inbox/Inbox';

/** How long the first paint may wait for the typeface before it goes ahead without it. */
const TYPE_WAIT = 250;

/**
 * Hanken Grotesk ships with the app and is served by this origin (and cached by
 * the service worker). The page is first drawn once its faces have loaded, so
 * text never reflows under the reader; a face that is not ready in time is
 * dropped for this visit instead of swapping in later. CJK text uses the
 * system's fonts, and figures and readouts use the system monospace.
 */
function loadTypeface(): Promise<void> {
  if (typeof FontFace === 'undefined' || !document.fonts) return Promise.resolve();
  const faces = [
    [
      latin,
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    ],
    [
      latinExtended,
      'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
    ],
  ].map(
    ([url, unicodeRange]) =>
      new FontFace('Hanken Grotesk Variable', `url("${url}") format("woff2")`, {
        weight: '100 900',
        style: 'normal',
        display: 'block',
        unicodeRange,
      }),
  );
  for (const face of faces) document.fonts.add(face);
  const settled = Promise.allSettled(faces.map((face) => face.load()));
  const late = new Promise((done) => setTimeout(done, TYPE_WAIT));
  return Promise.race([settled, late]).then(() => {
    for (const face of faces) if (face.status !== 'loaded') document.fonts.delete(face);
  });
}

// The page takes its theme now, so the background is right while the faces load.
applyInitialTheme();
const root = createRoot(document.getElementById('root')!);
void loadTypeface().finally(() =>
  root.render(
    <StrictMode>
      <ThemeProvider>
        <Inbox />
      </ThemeProvider>
    </StrictMode>,
  ),
);

installHeadlessApi();
registerServiceWorker();
