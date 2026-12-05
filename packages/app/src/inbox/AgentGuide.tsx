import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { agentTools, modelContext } from './agentTools';

const REFERENCE = 'https://github.com/DejavuMoe/PicForge/blob/master/docs/headless-api.md';
const SNIPPET = [
  'const { outputs } = await window.picforge.run({',
  '  operation: {',
  "    type: 'compress',",
  "    settings: { outputFormat: 'webp', quality: 80 },",
  '  },',
  '  inputs: [file], // File objects',
  '});',
  '// outputs: [{ role, name, blob, width?, height? }]',
].join('\n');

/** The snippet with its comments set back, so the call reads first. */
function Snippet() {
  return SNIPPET.split('\n').map((line, index) => {
    const at = line.indexOf('//');
    return (
      <span key={index}>
        {index > 0 && '\n'}
        {at < 0 ? line : line.slice(0, at)}
        {at >= 0 && <span className="nx-rem">{line.slice(at)}</span>}
      </span>
    );
  });
}

/**
 * What the page offers software: the WebMCP tools an agent in the browser can
 * call on this inbox, and the in-page API scripts call with files. Both are
 * read from the running page, so the dialog never claims what is not there.
 */
export function AgentGuide({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const title = useId();
  const close = useRef<HTMLButtonElement>(null);
  const code = useRef<HTMLPreElement>(null);
  const [host] = useState(() => modelContext() !== undefined);
  const [copied, setCopied] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const api = window.picforge;

  useEffect(() => {
    // As with an item's dialog: everything behind is out of reach until it
    // closes, and focus then returns to the button that opened it.
    const behind = [...document.querySelectorAll<HTMLElement>('.nx > :not(.nx-veil, .nx-update)')];
    for (const element of behind) element.inert = true;
    close.current?.focus();
    return () => {
      for (const element of behind) element.inert = false;
      document.querySelector<HTMLElement>('.nx-foot-api')?.focus();
    };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(SNIPPET))
      .then(
        () => setCopied(true),
        () => {
          // Without clipboard access the code is selected, ready to copy by hand.
          const range = document.createRange();
          if (code.current) range.selectNodeContents(code.current);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        },
      );
  };
  const trap = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const stops = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], [tabindex="0"]',
      ),
    ];
    const edge = stops.at(event.shiftKey ? 0 : -1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    stops.at(event.shiftKey ? -1 : 0)?.focus();
  };

  return (
    <div className="nx-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="nx-guide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        data-scrolled={scrolled || undefined}
        onKeyDown={trap}
      >
        {/* The title stays put beside the close button; only what follows scrolls. */}
        <header className="nx-guide-head">
          <span className="nx-lab">{t('agent.open')}</span>
          <h2 id={title}>{t('agent.title')}</h2>
        </header>
        <div
          className="nx-guide-body"
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          <p className="nx-guide-lead">{t('agent.lead')}</p>

          <section className="nx-guide-sec">
            <div className="nx-guide-row">
              <h3>{t('agent.webmcp.title')}</h3>
              <code>document.modelContext</code>
            </div>
            <p className="nx-state" data-on={host || undefined}>
              {t(host ? 'agent.webmcp.available' : 'agent.webmcp.missing')}
            </p>
            <p>{t('agent.webmcp.body')}</p>
            <ul className="nx-tools" aria-label={t('agent.webmcp.tools')}>
              {agentTools.map((tool) => (
                <li key={tool.name}>
                  <code>{tool.name}</code>
                </li>
              ))}
            </ul>
          </section>

          <section className="nx-guide-sec">
            <div className="nx-guide-row">
              <h3>{t('agent.headless.title')}</h3>
              <code>window.picforge</code>
            </div>
            <p className="nx-state" data-on={api ? true : undefined}>
              {t(api ? 'agent.headless.available' : 'agent.headless.missing')}
              {api && <span className="nx-ver">v{api.version}</span>}
            </p>
            <p>{t('agent.headless.body')}</p>
            <dl className="nx-ops">
              {api?.operations.map((operation) => (
                <div key={operation.type}>
                  <dt>
                    <code>{operation.type}</code>
                  </dt>
                  <dd>{t(`agent.ops.${operation.type}`, { defaultValue: operation.summary })}</dd>
                </div>
              ))}
              <div>
                <dt>
                  <code>inspect(file)</code>
                </dt>
                <dd>{t('agent.headless.inspect')}</dd>
              </div>
            </dl>
            <div className="nx-code">
              <div className="nx-code-bar">
                <span>JavaScript</span>
                {/* Both labels are laid out, so the button keeps its width when they swap. */}
                <button
                  type="button"
                  className="nx-btn nx-copy"
                  data-done={copied || undefined}
                  onClick={copy}
                >
                  <span aria-hidden={copied}>{t('agent.headless.copy')}</span>
                  <span aria-hidden={!copied}>{t('agent.headless.copied')}</span>
                </button>
              </div>
              <pre ref={code} tabIndex={0} aria-label={t('agent.headless.example')}>
                <code>
                  <Snippet />
                </code>
              </pre>
            </div>
            <a className="nx-link nx-ref" href={REFERENCE} target="_blank" rel="noreferrer">
              {t('agent.headless.docs')}
              <svg className="nx-glyph" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7 13 13.25 6.75M8 6.5h5.5V12" />
              </svg>
            </a>
          </section>
        </div>
        <button
          type="button"
          className="nx-x"
          ref={close}
          aria-label={t('inbox.close')}
          onClick={onClose}
        >
          <svg className="nx-glyph" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 5l10 10M15 5 5 15" />
          </svg>
        </button>
      </div>
    </div>
  );
}
