import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { FiArrowLeft, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { IconButton } from '../ui/IconButton';
import { FileName } from './Grid';

export function Detail({
  title,
  index,
  total,
  onPrev,
  onNext,
  onClose,
  returnTo,
  children,
}: {
  title: string;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  returnTo: HTMLElement | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    back.current?.focus();
    return () => {
      queueMicrotask(() => {
        // The grid is hidden before this component mounts, so remember the trigger at click time.
        const target = returnTo?.isConnected
          ? returnTo
          : document.querySelector<HTMLElement>('.pf-grid-pane:not([hidden]) .pf-tile-open');
        if (target?.checkVisibility()) target.focus({ preventScroll: true });
      });
    };
  }, [returnTo]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.fullscreenElement ||
        document.querySelector('.pf-select-menu, dialog[open]')
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, [contenteditable=true], [role=combobox], [role=slider], [role=radio]',
        )
      )
        return;
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && index > 0) onPrev();
      else if (event.key === 'ArrowRight' && index < total - 1) onNext();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [index, total, onPrev, onNext, onClose]);
  return (
    <section className="pf-detail" aria-label={title}>
      <header className="pf-detail-head">
        <IconButton
          ref={back}
          label={t('workbench.backToAll')}
          icon={<FiArrowLeft aria-hidden />}
          onClick={onClose}
        />
        <h2>
          <FileName name={title} />
        </h2>
        <span className="pf-detail-position">
          {index + 1} / {total}
        </span>
        <div className="pf-detail-pager">
          <IconButton
            label={t('preview.previous')}
            icon={<FiChevronLeft aria-hidden />}
            disabled={index <= 0}
            onClick={onPrev}
          />
          <IconButton
            label={t('preview.next')}
            icon={<FiChevronRight aria-hidden />}
            disabled={index >= total - 1}
            onClick={onNext}
          />
        </div>
      </header>
      <div className="pf-detail-stage">{children}</div>
    </section>
  );
}
