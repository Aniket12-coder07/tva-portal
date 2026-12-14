import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type TvaTheme = 'mix' | 'army' | 'navy' | 'airforce';
export type TvaMode = 'dark' | 'light';

export interface ThemePalette {
  id: TvaTheme;
  label: string;
  shortLabel: string;
  bg: string;
  panel: string;
  text: string;
  accent: string;
  secondary: string;
}

export const THEME_PALETTES: Record<TvaTheme, Record<TvaMode, ThemePalette>> = {
  mix: {
    dark: {
      id: 'mix',
      label: 'Mix (TVA Crest)',
      shortLabel: 'Mix',
      bg: '#0F1528',
      panel: '#16203A',
      text: '#E4D4C5',
      accent: '#C9A15B',
      secondary: '#374A30',
    },
    light: {
      id: 'mix',
      label: 'Mix (TVA Crest)',
      shortLabel: 'Mix',
      bg: '#F6F1E9',
      panel: '#FFFFFF',
      text: '#0F1528',
      accent: '#8A6428',
      secondary: '#374A30',
    },
  },
  army: {
    dark: {
      id: 'army',
      label: 'Indian Army',
      shortLabel: 'Army',
      bg: '#11160F',
      panel: '#1A2217',
      text: '#E8E4D0',
      accent: '#C2B280',
      secondary: '#4B5D34',
    },
    light: {
      id: 'army',
      label: 'Indian Army',
      shortLabel: 'Army',
      bg: '#F2F0E4',
      panel: '#FFFFFF',
      text: '#1B2315',
      accent: '#5E5421',
      secondary: '#4B5D34',
    },
  },
  navy: {
    dark: {
      id: 'navy',
      label: 'Indian Navy',
      shortLabel: 'Navy',
      bg: '#0A1A33',
      panel: '#11264A',
      text: '#F2F5FA',
      accent: '#D4AF37',
      secondary: '#2B5C9E',
    },
    light: {
      id: 'navy',
      label: 'Indian Navy',
      shortLabel: 'Navy',
      bg: '#EEF3F9',
      panel: '#FFFFFF',
      text: '#0A1A33',
      accent: '#8A6D1A',
      secondary: '#1F4E8C',
    },
  },
  airforce: {
    dark: {
      id: 'airforce',
      label: 'Indian Air Force',
      shortLabel: 'Air Force',
      bg: '#0A1424',
      panel: '#12233B',
      text: '#EAF2FA',
      accent: '#7CC0F0',
      secondary: '#9FB1C4',
    },
    light: {
      id: 'airforce',
      label: 'Indian Air Force',
      shortLabel: 'Air Force',
      bg: '#F1F6FB',
      panel: '#FFFFFF',
      text: '#0A1A2E',
      accent: '#14639E',
      secondary: '#5B7088',
    },
  },
};

const STORAGE_THEME_KEY = 'tva-theme';
const STORAGE_MODE_KEY = 'tva-mode';

function getInitialTheme(): TvaTheme {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'mix' || saved === 'army' || saved === 'navy' || saved === 'airforce') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'mix';
}

function getInitialMode(): TvaMode {
  try {
    const saved = localStorage.getItem(STORAGE_MODE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // Default to dark
  }
  return 'dark';
}

interface ThemeContextValue {
  theme: TvaTheme;
  mode: TvaMode;
  palette: ThemePalette;
  setTheme: (theme: TvaTheme) => void;
  setMode: (mode: TvaMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<TvaTheme>(getInitialTheme);
  const [mode, setModeState] = useState<TvaMode>(getInitialMode);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-mode', mode);
    try {
      localStorage.setItem(STORAGE_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, [mode]);

  const value = useMemo<ThemeContextValue>(() => {
    return {
      theme,
      mode,
      palette: THEME_PALETTES[theme][mode],
      setTheme: setThemeState,
      setMode: setModeState,
      toggleMode: () => setModeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    };
  }, [theme, mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
