import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeMode = 'light' | 'dark';
export type AccessibilityPreset =
  | 'standard'
  | 'low-vision'
  | 'dyslexia'
  | 'motor'
  | 'motion-safe';

export interface AccessibilitySettings {
  preset: AccessibilityPreset;
  fontScale: 100 | 112.5 | 125;
  highContrast: boolean;
  dyslexiaSpacing: boolean;
  largeTargets: boolean;
  reducedMotion: boolean;
  underlineLinks: boolean;
  colorBlindSafe: boolean;
}

const DEFAULT_A11Y: AccessibilitySettings = {
  preset: 'standard',
  fontScale: 100,
  highContrast: false,
  dyslexiaSpacing: false,
  largeTargets: false,
  reducedMotion: false,
  underlineLinks: false,
  colorBlindSafe: false,
};

const PRESET_MAP: Record<AccessibilityPreset, AccessibilitySettings> = {
  standard: { ...DEFAULT_A11Y, preset: 'standard' },
  'low-vision': {
    preset: 'low-vision',
    fontScale: 112.5,
    highContrast: true,
    dyslexiaSpacing: false,
    largeTargets: false,
    reducedMotion: false,
    underlineLinks: true,
    colorBlindSafe: true,
  },
  dyslexia: {
    preset: 'dyslexia',
    fontScale: 112.5,
    highContrast: false,
    dyslexiaSpacing: true,
    largeTargets: false,
    reducedMotion: false,
    underlineLinks: true,
    colorBlindSafe: false,
  },
  motor: {
    preset: 'motor',
    fontScale: 100,
    highContrast: false,
    dyslexiaSpacing: false,
    largeTargets: true,
    reducedMotion: false,
    underlineLinks: false,
    colorBlindSafe: false,
  },
  'motion-safe': {
    preset: 'motion-safe',
    fontScale: 100,
    highContrast: false,
    dyslexiaSpacing: false,
    largeTargets: false,
    reducedMotion: true,
    underlineLinks: false,
    colorBlindSafe: false,
  },
};

const THEME_KEY = 'darb_theme';
const A11Y_KEY = 'darb_a11y_settings';

interface ThemeAccessibilityContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  a11y: AccessibilitySettings;
  applyPreset: (preset: AccessibilityPreset) => void;
  updateA11y: (patch: Partial<AccessibilitySettings>) => void;
  resetA11y: () => void;
}

const ThemeAccessibilityContext = createContext<ThemeAccessibilityContextValue | null>(null);

export function ThemeAccessibilityProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [a11y, setA11y] = useState<AccessibilitySettings>(() => {
    try {
      const raw = localStorage.getItem(A11Y_KEY);
      if (raw) {
        return { ...DEFAULT_A11Y, ...(JSON.parse(raw) as Partial<AccessibilitySettings>) };
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_A11Y;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = `${a11y.fontScale}%`;
    root.setAttribute('data-a11y-contrast', a11y.highContrast ? 'high' : 'normal');
    root.setAttribute('data-a11y-dyslexia', a11y.dyslexiaSpacing ? 'true' : 'false');
    root.setAttribute('data-a11y-targets', a11y.largeTargets ? 'large' : 'normal');
    root.setAttribute('data-a11y-motion', a11y.reducedMotion ? 'reduced' : 'normal');
    root.setAttribute('data-a11y-underline', a11y.underlineLinks ? 'true' : 'false');
    root.setAttribute('data-a11y-colorblind', a11y.colorBlindSafe ? 'true' : 'false');
    localStorage.setItem(A11Y_KEY, JSON.stringify(a11y));
  }, [a11y]);

  const setTheme = (mode: ThemeMode) => setThemeState(mode);
  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));

  const applyPreset = (preset: AccessibilityPreset) => {
    setA11y({ ...PRESET_MAP[preset] });
  };

  const updateA11y = (patch: Partial<AccessibilitySettings>) => {
    setA11y((prev) => ({ ...prev, ...patch }));
  };

  const resetA11y = () => setA11y({ ...DEFAULT_A11Y });

  return (
    <ThemeAccessibilityContext.Provider
      value={{ theme, toggleTheme, setTheme, a11y, applyPreset, updateA11y, resetA11y }}
    >
      {children}
    </ThemeAccessibilityContext.Provider>
  );
}

export function useThemeAccessibility() {
  const ctx = useContext(ThemeAccessibilityContext);
  if (!ctx) throw new Error('useThemeAccessibility must be used within ThemeAccessibilityProvider');
  return ctx;
}
