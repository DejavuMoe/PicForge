import { useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CANVAS, ThemeContext } from '../contexts/ThemeContext';
import { SUPPORTED_LANGUAGES, chooseLanguage } from '../i18n';
import { SERVICE_WORKER_UPDATE_EVENT, applyServiceWorkerUpdate } from '../registerServiceWorker';

/** The mark: a p whose bowl is the ring of a live picture, with the result at its centre. */
export function Mark() {
  return (
    <svg className="nx-mark" viewBox="0 0 64 64" aria-hidden="true">
      <g transform="translate(-1.2 -0.8)">
        <path d="M15 10a5 5 0 0 1 5 5v38a5 5 0 0 1-10 0V15a5 5 0 0 1 5-5z" />
        <path
          fillRule="evenodd"
          d="M37 7.5a19.5 19.5 0 1 1 0 39a19.5 19.5 0 1 1 0-39zM37 17.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19z"
        />
        <path className="nx-mark-dot" d="M37 21.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11z" />
      </g>
    </svg>
  );
}

/** Language, theme and the source link, at the end of the header. */
export function Preferences() {
  const { t, i18n } = useTranslation();
  const theme = useContext(ThemeContext);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const language = i18n.resolvedLanguage ?? 'en';

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', CANVAS[theme.colorMode]);
  }, [theme.colorMode]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      // Focus inside the menu would otherwise fall to the document when it closes.
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="nx-prefs">
      <div className="nx-tool nx-lang" data-open={open || undefined} ref={root}>
        <button
          type="button"
          ref={trigger}
          className="nx-icon"
          aria-label={t('workbench.language')}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="7.25" />
            <path d="M2.75 10h14.5M10 2.75c2.2 2 3.3 4.4 3.3 7.25S12.2 15.25 10 17.25C7.8 15.25 6.7 12.85 6.7 10S7.8 4.75 10 2.75z" />
          </svg>
        </button>
        <div className="nx-pop">
          {SUPPORTED_LANGUAGES.map(({ code, label }) => (
            <button
              key={code}
              type="button"
              className="nx-opt"
              lang={code}
              aria-pressed={code === language}
              onClick={() => {
                void chooseLanguage(code);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="nx-icon"
        aria-label={t('tooltips.toggleColorMode')}
        onClick={theme.toggleColorMode}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          {theme.colorMode === 'dark' ? (
            <>
              <circle cx="10" cy="10" r="3.5" />
              <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
            </>
          ) : (
            <path d="M16.5 11.6A6.75 6.75 0 0 1 8.4 3.5a6.75 6.75 0 1 0 8.1 8.1z" />
          )}
        </svg>
      </button>
      <a
        className="nx-icon"
        href="https://github.com/DejavuMoe/PicForge"
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="nx-solid">
          <path d="M10 1.9a8.1 8.1 0 0 0-2.56 15.79c.4.07.55-.18.55-.39v-1.37c-2.25.49-2.73-1.08-2.73-1.08-.37-.94-.9-1.19-.9-1.19-.73-.5.06-.49.06-.49.81.06 1.24.83 1.24.83.72 1.24 1.9.88 2.36.67.07-.52.28-.88.51-1.08-1.8-.2-3.69-.9-3.69-4a3.13 3.13 0 0 1 .83-2.17 2.9 2.9 0 0 1 .08-2.14s.68-.22 2.23.83a7.7 7.7 0 0 1 4.06 0c1.55-1.05 2.23-.83 2.23-.83.44 1.11.16 1.94.08 2.14a3.13 3.13 0 0 1 .83 2.17c0 3.11-1.9 3.8-3.7 4 .29.25.55.74.55 1.5v2.21c0 .22.15.47.56.39A8.1 8.1 0 0 0 10 1.9z" />
        </svg>
      </a>
    </div>
  );
}

/** A waiting service worker never reloads on its own; the user chooses when. */
export function UpdateNotice() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener(SERVICE_WORKER_UPDATE_EVENT, show);
    return () => window.removeEventListener(SERVICE_WORKER_UPDATE_EVENT, show);
  }, []);
  if (!ready) return null;
  return (
    <div className="nx-update" role="status">
      <span>{t('pwa.updateReady')}</span>
      <button type="button" className="nx-btn" onClick={applyServiceWorkerUpdate}>
        {t('pwa.refresh')}
      </button>
    </div>
  );
}

/**
 * The sponsor's wordmark as published (v.ps/brand/logo_dark.svg), flattened into
 * one colour that follows the ink: dark on light, light on dark. Inline, so the
 * page loads nothing from elsewhere.
 */
function VpsMark() {
  return (
    <svg
      className="nx-vps"
      viewBox="0 0 331.86 123.26"
      fill="currentColor"
      role="img"
      aria-label="V.PS"
    >
      <path d="M101.11,19H82.59a.55.55,0,0,0-.51.34l-3.69,8.36a.6.6,0,0,0,.51.85H97.43a.55.55,0,0,0,.51-.34l3.69-8.36A.6.6,0,0,0,101.11,19Z" />
      <path d="M94.93,33H76.41a.56.56,0,0,0-.51.35L70.53,45.54a.6.6,0,0,0,.51.86H89.57a.59.59,0,0,0,.51-.35l5.37-12.17A.61.61,0,0,0,94.93,33Z" />
      <path d="M108.39,2.45H89.89a.55.55,0,0,0-.51.34l-4.81,10.9a.61.61,0,0,0,.51.86h18.53a.56.56,0,0,0,.51-.35l4.8-10.87Z" />
      <path d="M86.16,50.86H69.75a1.14,1.14,0,0,0-1,.71L54,86.67,20.11,5.51a4.76,4.76,0,0,0-4.32-3.06H0c.06.16.11.33.18.5L46.07,113c2,4.78,7.08,6.85,11.35,4.62h0a8.5,8.5,0,0,0,1.74-1.22,9.49,9.49,0,0,0,2.71-3.66L87.18,52.63A1.24,1.24,0,0,0,86.16,50.86Z" />
      <rect x="101.31" y="104.85" width="15" height="15" rx="7.5" />
      <path d="M221,15.46v-10a2.91,2.91,0,0,0-2.91-2.91H144.92A2.91,2.91,0,0,0,142,5.42v110.1a2.91,2.91,0,0,0,2.91,2.92h11.34a2.92,2.92,0,0,0,2.91-2.92V65.08a1.54,1.54,0,0,1,1.54-1.54h57.38A2.91,2.91,0,0,0,221,60.63V50.57a1.34,1.34,0,0,0-.05-.35V15.8A1.27,1.27,0,0,0,221,15.46Zm-15.8,32.2a1.54,1.54,0,0,1-1.54,1.54H160.71a1.54,1.54,0,0,1-1.54-1.54V18.37a1.54,1.54,0,0,1,1.54-1.54h42.95a1.54,1.54,0,0,1,1.54,1.54Z" />
      <path
        stroke="currentColor"
        strokeMiterlimit={10}
        strokeWidth={6}
        d="M328.86,88.31q0,14.73-10,23.33T291,120.26q-16.63,0-26.59-7-9.63-6.75-12.39-19.67a.92.92,0,0,1,.72-1.09L260.43,91h0q4.31,22.24,29.55,22.24,14,0,21.87-6.27t7.85-18.31q0-8.65-4.9-14.07t-15.38-8.49L287.26,62.6c-2.55-.76-5.14-1.52-7.76-2.31a63.18,63.18,0,0,1-7.57-2.79,43.57,43.57,0,0,1-6.82-3.76,23.38,23.38,0,0,1-5.52-5.17,23.93,23.93,0,0,1-3.69-7,28.55,28.55,0,0,1-1.36-9.22q0-14,9.26-21.67T289.88,3q15.71,0,24.59,5.74,8.55,5.53,11.81,17.65a.92.92,0,0,1-.72,1.13l-7,1.28a.91.91,0,0,1-1.05-.7Q313.26,10,289.79,10,277,10,270.3,15.53t-6.69,16.34a19.12,19.12,0,0,0,2.62,10.39,21.18,21.18,0,0,0,7.48,7q4.86,2.82,19,6.71l8.78,2.42q14.77,4.05,21.08,11.16T328.86,88.31Z"
      />
    </svg>
  );
}

/** Authorship, version, the agent reference and sponsorship, shown while the inbox is empty. */
export function Footer({ onAgentGuide }: { onAgentGuide: () => void }) {
  const { t } = useTranslation();
  return (
    <footer className="nx-foot">
      <a href="https://blog.dejavu.moe/" target="_blank" rel="noreferrer">
        © 2026 DejavuMoe
      </a>
      <span className="nx-here">
        {t('inbox.local')} · <span className="nx-ver">v{__APP_VERSION__}</span> ·{' '}
        {/* A button, not a link: it opens a dialog in the page. */}
        <button type="button" className="nx-foot-api" aria-haspopup="dialog" onClick={onAgentGuide}>
          <span>{t('agent.open')}</span>
        </button>
      </span>
      <a className="nx-sponsor" href="https://zsh.moe/vps" target="_blank" rel="noreferrer">
        <span>{t('workbench.sponsor')}</span>
        <VpsMark />
      </a>
    </footer>
  );
}
