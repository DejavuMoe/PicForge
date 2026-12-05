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

/** Authorship, version and sponsorship, shown while the inbox is empty. */
export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="nx-foot">
      <a href="https://blog.dejavu.moe/" target="_blank" rel="noreferrer">
        © 2026 DejavuMoe
      </a>
      <span className="nx-here">
        {t('inbox.local')} · <span className="nx-ver">v{__APP_VERSION__}</span>
      </span>
      <a href="https://sa.net/?ref=https://picforge.de" target="_blank" rel="noreferrer">
        {t('workbench.sponsor')}
      </a>
    </footer>
  );
}
