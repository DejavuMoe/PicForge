import {
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ColorMode = 'light' | 'dark';
export interface ThemeColors {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
}
/**
 * The canvas of each theme, for the browser chrome. Mirrors --nx-canvas in
 * inbox/inbox.css and the body background in inbox/base.css.
 */
export const CANVAS: Record<ColorMode, string> = { light: '#f5f6f4', dark: '#0a0b0b' };
export const ThemeContext = createContext<ThemeColors>({
  colorMode: 'dark',
  setColorMode: () => undefined,
  toggleColorMode: () => undefined,
});
const COLOR_KEY = 'picforge-color-mode';
function storedMode(): ColorMode | null {
  try {
    const mode = localStorage.getItem(COLOR_KEY);
    return mode === 'light' || mode === 'dark' ? mode : null;
  } catch {
    return null;
  }
}
function systemMode(): ColorMode {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyMode(mode: ColorMode) {
  document.documentElement.dataset.pfTheme = mode;
  document.documentElement.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CANVAS[mode]);
}
/** Sets the document's theme before React renders, from the stored choice or the system. */
export function applyInitialTheme() {
  applyMode(storedMode() ?? systemMode());
}
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ColorMode | null>(storedMode);
  const [system, setSystem] = useState<ColorMode>(systemMode);
  // The system setting leads until the visitor chooses for themselves.
  const colorMode = preference ?? system;
  const setColorMode = useCallback((mode: ColorMode) => {
    setPreference(mode);
    try {
      localStorage.setItem(COLOR_KEY, mode);
    } catch {
      /* Preferences still work for this visit. */
    }
  }, []);
  const toggleColorMode = useCallback(
    () => setColorMode(colorMode === 'light' ? 'dark' : 'light'),
    [colorMode, setColorMode],
  );
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystem(query.matches ? 'dark' : 'light');
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    applyMode(colorMode);
  }, [colorMode]);
  const value = useMemo(
    () => ({ colorMode, setColorMode, toggleColorMode }),
    [colorMode, setColorMode, toggleColorMode],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
