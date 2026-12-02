import type { TFunction } from 'i18next';
import type { ImageFile } from '../../../types';

/** The message for a failed image, shared by its row and its detail view. */
export function errorMessage(file: ImageFile, t: TFunction): string {
  if (file.error?.startsWith('Animation: '))
    return t(`animationErrors.${file.error.slice(11)}`, {
      defaultValue: t('workbench.processingFailed'),
    });
  return t('workbench.processingFailed');
}
