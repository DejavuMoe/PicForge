import type { CompressSettings } from '@pic-forge/codecs';
import { cloneSettings } from '@pic-forge/core/settings';
import type { ImageFile } from '../types';

export {
  applyPresetSettings,
  cloneSettings,
  getSettingsHash,
  mergeSettings,
  normalizeSettings,
} from '@pic-forge/core/settings';

export function getEffectiveSettings(
  file: ImageFile,
  globalSettings: CompressSettings,
): CompressSettings {
  if (file.settingsMode === 'custom' && file.customSettings) {
    return cloneSettings(file.customSettings);
  }
  return cloneSettings(globalSettings);
}
