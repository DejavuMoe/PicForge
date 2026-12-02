import type { ReactNode } from 'react';
import { FiUpload } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import type { ToolId } from '../../types';
import { Button } from '../ui/Button';

export function ImportPrompt({
  tool,
  onChoose,
  children,
}: {
  tool: ToolId;
  onChoose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const formats =
    tool === 'compression'
      ? t('workbench.formatHint').split(' · ')
      : [tool === 'android' ? 'JPG → JPG + MP4' : 'HEIC + MOV → JPG + MP4'];
  return (
    <section
      className="pf-import"
      data-testid={tool === 'compression' ? 'drop-zone' : `${tool}-drop-zone`}
    >
      <div className="pf-import-content">
        <FiUpload className="pf-import-icon" aria-hidden />
        <h2>{t(`motion.${tool}`)}</h2>
        <p className="pf-import-description">{t(`entry.${tool}`)}</p>
        <Button variant="primary" size="lg" onClick={onChoose}>
          {t('entry.choose')}
        </Button>
        <p className="pf-import-hint">
          {t(tool === 'compression' ? 'workbench.dropHint' : 'entry.dropHint')}
        </p>
        <ul className="pf-import-formats" aria-label={t('workbench.format')}>
          {formats.map((format) => (
            <li key={format}>{format}</li>
          ))}
        </ul>
        {children}
      </div>
    </section>
  );
}
