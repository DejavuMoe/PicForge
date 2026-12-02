import type { ReactNode } from 'react';
import { FiPlus } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { SiteFooter } from '../shell/SiteFooter';
import { Button } from '../ui/Button';

/** Stable entry, batch and detail geometry for all three tools. */
export function Workspace({
  empty,
  title,
  onAdd,
  addDisabled,
  notice,
  gallery,
  detail,
  panel,
}: {
  empty?: ReactNode;
  title: string;
  onAdd: () => void;
  addDisabled?: boolean;
  notice?: ReactNode;
  gallery: ReactNode;
  detail?: ReactNode;
  panel: ReactNode;
}) {
  const { t } = useTranslation();
  if (empty)
    return (
      <main className="pf-empty-workspace" data-testid="app-main">
        {empty}
        <SiteFooter />
      </main>
    );
  return (
    <main className="pf-workbench" data-testid="app-main">
      <div className="pf-workbench-main">
        {notice && (
          <p className="pf-gallery-notice" role="alert">
            {notice}
          </p>
        )}
        <section className="pf-grid-pane" hidden={!!detail} aria-label={t('workbench.files')}>
          <header className="pf-grid-head">
            <h2>{title}</h2>
            <Button icon={<FiPlus aria-hidden />} disabled={addDisabled} onClick={onAdd}>
              {t('workbench.add')}
            </Button>
          </header>
          <div className="pf-grid-scroll" data-testid="file-list-panel">
            {gallery}
          </div>
        </section>
        {detail}
      </div>
      {panel}
    </main>
  );
}
