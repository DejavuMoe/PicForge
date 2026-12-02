import { useId, useRef, useState, type ReactNode } from 'react';
import { FiChevronUp } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

/** A persistent desktop aside; on phones its summary toggles the same settings body. */
export function Panel({
  summary,
  children,
  action,
  label,
}: {
  summary: ReactNode;
  children: ReactNode;
  action: ReactNode;
  label?: string;
}) {
  const { t } = useTranslation();
  const title = label ?? t('workbench.outputSettings');
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <aside
      className="pf-panel"
      data-expanded={expanded}
      aria-label={title}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          !expanded ||
          document.querySelector('.pf-select-menu, dialog[open]')
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="pf-panel-toggle"
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={() => setExpanded(!expanded)}
      >
        <span>{expanded ? title : summary}</span>
        <span className="pf-panel-toggle-label">
          <span className="pf-sr-only">{title}</span>
          <FiChevronUp aria-hidden />
        </span>
      </button>
      <div id={bodyId} className="pf-panel-body">
        {children}
      </div>
      <div className="pf-panel-action">{action}</div>
    </aside>
  );
}
