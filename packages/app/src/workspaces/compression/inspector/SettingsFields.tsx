import { useTranslation } from 'react-i18next';
import type { CompressSettings, OutputFormat, ResizeMethod } from '@pic-forge/codecs';
import { NumberField } from '../../../components/ui/NumberField';
import { RangeField } from '../../../components/ui/RangeField';
import { RadioRail, Segmented } from '../../../components/ui/Segmented';
import { Select } from '../../../components/ui/Select';
import { Switch } from '../../../components/ui/Switch';
import { PRESETS, type Preset } from '../../../stores/presets';
import { FORMAT_OPTIONS } from '../../../types';
import { AdvancedControls } from './AdvancedControls';

export interface SettingsFieldsProps {
  settings: CompressSettings;
  updateSettings: (partial: Partial<CompressSettings>) => void;
}

const DEFAULT_RESIZE: NonNullable<CompressSettings['resize']> = {
  enabled: false,
  mode: 'absolute',
  maxWidth: 1920,
  maxHeight: 1080,
  percentage: 50,
  method: 'contain',
};

/** A preset is current when format, quality and its own advanced options all match. */
export function matchesPreset(settings: CompressSettings, preset: Preset) {
  const advanced = (settings.advanced ?? {}) as Record<string, unknown>;
  return (
    settings.outputFormat === preset.settings.outputFormat &&
    settings.quality === preset.settings.quality &&
    Object.entries(preset.settings.advanced ?? {}).every(([key, value]) => advanced[key] === value)
  );
}

/** Applying a recipe replaces format, quality and advanced; resize is kept. */
export function PresetList({
  settings,
  onApply,
}: {
  settings: CompressSettings;
  onApply: (preset: Preset) => void;
}) {
  const { t } = useTranslation();
  const selected = PRESETS.find((preset) => matchesPreset(settings, preset));
  return (
    <div className="pf-field">
      <span className="pf-field-label">{t('settings.title')}</span>
      <Select
        aria-label={t('settings.title')}
        value={selected?.id ?? ''}
        onValueChange={(value) => {
          const preset = PRESETS.find((item) => item.id === value);
          if (preset) onApply(preset);
        }}
      >
        <option value="" disabled>
          {t('workbench.customSettings')}
        </option>
        {PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {t(preset.labelKey)}
          </option>
        ))}
      </Select>
    </div>
  );
}
/**
 * Format, quality, resize and the active format's advanced options. The dock already
 * shows format and quality for the batch, so its panel passes `basics={false}`.
 */
export function SettingsFields({
  settings,
  updateSettings,
  idPrefix,
  basics = true,
}: SettingsFieldsProps & { idPrefix: string; basics?: boolean }) {
  const { t } = useTranslation();
  const resize = settings.resize ?? DEFAULT_RESIZE;
  const lossless = settings.outputFormat === 'oxipng';
  const updateResize = (partial: Partial<typeof resize>) =>
    updateSettings({ resize: { ...resize, ...partial } });
  const contain = resize.method === 'contain';
  return (
    <>
      {basics && (
        <>
          <div className="pf-field">
            <span className="pf-field-label" aria-hidden>
              {t('workbench.format')}
            </span>
            <RadioRail
              className="is-fill pf-format-rail"
              label={t('workbench.format')}
              value={settings.outputFormat}
              options={FORMAT_OPTIONS}
              onChange={(value) => updateSettings({ outputFormat: value as OutputFormat })}
            />
            <p className="pf-field-hint">{t(`workbench.formatNotes.${settings.outputFormat}`)}</p>
          </div>
          <div className={lossless ? 'pf-field is-off' : 'pf-field'}>
            <label className="pf-field-label" htmlFor={`${idPrefix}-quality`}>
              {t('settings.quality')}
            </label>
            <RangeField
              id={`${idPrefix}-quality`}
              disabled={lossless}
              min={0}
              max={100}
              value={settings.quality}
              label={t('settings.quality')}
              valueLabel={t('workbench.qualityValue')}
              onChange={(quality) => updateSettings({ quality })}
            />
            <p className="pf-field-hint">
              {t(lossless ? 'workbench.losslessHint' : 'workbench.qualityHint')}
            </p>
          </div>
        </>
      )}
      <div className="pf-field">
        <div className="pf-field-row">
          <span className="pf-field-label">{t('settings.resize')}</span>
          <Switch
            checked={resize.enabled}
            label={t('settings.resize')}
            onChange={(enabled) => updateResize({ enabled })}
          />
        </div>
        {resize.enabled && (
          <>
            <Segmented
              className="is-fill"
              label={t('settings.resizeSettings')}
              value={resize.mode}
              options={[
                { value: 'absolute', label: t('settings.absoluteMode') },
                { value: 'percentage', label: t('settings.percentageMode') },
              ]}
              onChange={(mode) => updateResize({ mode: mode as 'absolute' | 'percentage' })}
            />
            {resize.mode === 'absolute' ? (
              <div className="pf-pair">
                <label className="pf-mini-field">
                  <span>{t(contain ? 'workbench.maxWidth' : 'settings.width')}</span>
                  <span className="pf-unit-input">
                    <NumberField
                      min={1}
                      max={10000}
                      value={resize.maxWidth}
                      aria-label={t('settings.width')}
                      onValueChange={(maxWidth) => updateResize({ maxWidth })}
                    />
                    <span aria-hidden>px</span>
                  </span>
                </label>
                <label className="pf-mini-field">
                  <span>{t(contain ? 'workbench.maxHeight' : 'settings.height')}</span>
                  <span className="pf-unit-input">
                    <NumberField
                      min={1}
                      max={10000}
                      value={resize.maxHeight}
                      aria-label={t('settings.height')}
                      onValueChange={(maxHeight) => updateResize({ maxHeight })}
                    />
                    <span aria-hidden>px</span>
                  </span>
                </label>
              </div>
            ) : (
              <div className="pf-mini-field">
                <span>{t('settings.percentageMode')}</span>
                <RangeField
                  min={1}
                  max={100}
                  value={resize.percentage}
                  label={t('settings.percentageMode')}
                  valueLabel={t('settings.percentageMode')}
                  onChange={(percentage) => updateResize({ percentage })}
                />
              </div>
            )}
            <label className="pf-mini-field">
              <span>{t('settings.fitMethod')}</span>
              <Select
                value={resize.method}
                aria-label={t('settings.fitMethod')}
                onValueChange={(value) => updateResize({ method: value as ResizeMethod })}
              >
                {(['contain', 'cover', 'stretch'] as const).map((method) => (
                  <option key={method} value={method}>
                    {t(`settings.fit.${method}`)}
                  </option>
                ))}
              </Select>
            </label>
            {contain && <p className="pf-field-hint">{t('workbench.containHint')}</p>}
          </>
        )}
      </div>
      <details className="pf-disclosure">
        <summary>{t('settings.advancedTitle')}</summary>
        <AdvancedControls settings={settings} updateSettings={updateSettings} />
      </details>
    </>
  );
}
