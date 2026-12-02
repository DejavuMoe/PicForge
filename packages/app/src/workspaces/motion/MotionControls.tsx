import { useTranslation } from 'react-i18next';
import { RangeField } from '../../components/ui/RangeField';
import { Select } from '../../components/ui/Select';
import { Switch } from '../../components/ui/Switch';
import type { MotionSettings } from '@pic-forge/core/motion/media';

const PRESETS = ['balanced', 'quality', 'compact'] as const;

/**
 * Settings apply to the batch and lock once a run starts or results exist.
 */
export function MotionControls({
  android,
  settings,
  onSettings,
  locked,
  running,
}: {
  android: boolean;
  settings: MotionSettings;
  onSettings: (settings: MotionSettings) => void;
  locked: boolean;
  running: boolean;
}) {
  const { t } = useTranslation();
  if (android) return <p className="pf-field-hint">{t('motion.lossless')}</p>;
  const update = (partial: Partial<MotionSettings>) => onSettings({ ...settings, ...partial });
  return (
    <section aria-label={t('workbench.conversionSettings')}>
      {locked && !running && <p className="pf-field-hint">{t('motion.lockedHint')}</p>}
      <fieldset className="pf-form" disabled={locked}>
        <label className="pf-field">
          <span className="pf-field-label">{t('motion.preset')}</span>
          <Select
            value={settings.preset}
            aria-label={t('motion.preset')}
            disabled={locked}
            onValueChange={(value) => update({ preset: value as MotionSettings['preset'] })}
          >
            {PRESETS.map((value) => (
              <option value={value} key={value}>
                {t(`motion.${value}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className="pf-field">
          <span className="pf-field-label">{t('motion.fps')}</span>
          <Select
            value={settings.fps}
            aria-label={t('motion.fps')}
            disabled={locked}
            onValueChange={(value) => update({ fps: value as MotionSettings['fps'] })}
          >
            <option value="source">{t('motion.sourceFps')}</option>
            <option value="30">30 fps</option>
          </Select>
        </label>
        <div className="pf-field">
          <span className="pf-field-label">{t('motion.jpegQuality')}</span>
          <RangeField
            min={60}
            max={95}
            value={settings.quality}
            disabled={locked}
            label={t('motion.jpegQuality')}
            valueLabel={t('workbench.qualityValue')}
            onChange={(quality) => update({ quality })}
          />
        </div>
        <div className="pf-field pf-field-row">
          <span className="pf-field-label">{t('motion.audio')}</span>
          <Switch
            checked={settings.audio}
            label={t('motion.audio')}
            disabled={locked}
            onChange={(audio) => update({ audio })}
          />
        </div>
      </fieldset>
      <details className="pf-disclosure">
        <summary>{t('workbench.pairingHelp')}</summary>
        <div>
          <p className="pf-field-hint">{t('motion.pairing')}</p>
          <p className="pf-field-hint">{t('motion.iosNote')}</p>
          <p className="pf-field-hint">{t('motion.offline')}</p>
        </div>
      </details>
    </section>
  );
}
