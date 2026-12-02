import { useEffect, useId, useRef } from 'react';
import { FiGithub, FiMoon, FiSun, FiMoreHorizontal } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '../../hooks/useThemeColors';
import { SUPPORTED_LANGUAGES, chooseLanguage } from '../../i18n';
import type { ToolId } from '../../types';
import { IconButton } from '../ui/IconButton';
import { Select } from '../ui/Select';
import { PHONE_QUERY, useMediaQuery } from '../ui/media';
import { BrandMark } from './BrandMark';

export const TOOLS = ['compression', 'android', 'ios'] as const;

export function Header({ tool, onSelect }: { tool: ToolId; onSelect: (tool: ToolId) => void }) {
  const { t, i18n } = useTranslation();
  const theme = useThemeColors();
  const mobile = useMediaQuery(PHONE_QUERY);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);
  const preferences = (
    <>
      <Select
        variant={mobile ? 'field' : 'quiet'}
        aria-label={t('workbench.language')}
        value={i18n.resolvedLanguage ?? 'en'}
        onValueChange={(value) => void chooseLanguage(value)}
      >
        {SUPPORTED_LANGUAGES.map(({ code, label }) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </Select>
      <IconButton
        className="pf-theme-button"
        label={t('tooltips.toggleColorMode')}
        icon={theme.colorMode === 'dark' ? <FiSun aria-hidden /> : <FiMoon aria-hidden />}
        onClick={theme.toggleColorMode}
      />
      <a
        className="pf-icon-button pf-github-link"
        href="https://github.com/DejavuMoe/PicForge"
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub"
        data-tooltip="GitHub"
      >
        <FiGithub aria-hidden />
      </a>
    </>
  );
  return (
    <header className="pf-header">
      <button
        type="button"
        className="pf-brand-button"
        onClick={() => onSelect('compression')}
        aria-label={`PicForge · ${t('nav.compression')}`}
      >
        <BrandMark />
        <span className="pf-brand-title">PicForge</span>
      </button>
      <nav className="pf-tool-nav" aria-label={t('workbench.tools')}>
        {TOOLS.map((value) => (
          <button
            type="button"
            key={value}
            className="pf-tool-tab"
            aria-current={tool === value ? 'page' : undefined}
            onClick={() => {
              menu.current?.hidePopover();
              onSelect(value);
            }}
          >
            {t(`nav.${value}`)}
          </button>
        ))}
      </nav>
      <div className="pf-header-actions">
        {mobile ? (
          <>
            <IconButton
              label={t('workbench.preferences')}
              icon={<FiMoreHorizontal aria-hidden />}
              popoverTarget={menuId}
            />
            <div ref={menu} id={menuId} popover="auto" className="pf-preferences">
              {preferences}
            </div>
          </>
        ) : (
          preferences
        )}
      </div>
    </header>
  );
}
