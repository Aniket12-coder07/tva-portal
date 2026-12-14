import React from 'react';
import { Moon, Sun, Palette } from 'lucide-react';
import { THEME_PALETTES, TvaTheme, useTheme } from '../theme/ThemeContext';

const THEME_ORDER: TvaTheme[] = ['mix', 'army', 'navy', 'airforce'];

export const ThemeSwitcher: React.FC = () => {
  const { theme, mode, setTheme, toggleMode } = useTheme();

  return (
    <div
      className="tva-glass inline-flex flex-wrap items-center gap-1.5 rounded-full px-2.5 py-1.5"
      role="group"
      aria-label="Theme and color mode switcher"
    >
      <span className="hidden items-center gap-1 pl-1.5 pr-1 text-[11px] font-semibold uppercase tracking-widest text-tva-muted sm:inline-flex">
        <Palette className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
        Theme
      </span>

      <div className="flex items-center gap-1" role="radiogroup" aria-label="Service theme">
        {THEME_ORDER.map((id) => {
          const item = THEME_PALETTES[id][mode];
          const isActive = theme === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={isActive}
              onClick={() => setTheme(id)}
              title={item.label}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent ${
                isActive
                  ? 'bg-tva-accent text-tva-accent-contrast shadow-sm'
                  : 'text-tva-text hover:bg-tva-panel'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full border border-current/30"
                style={{ backgroundColor: isActive ? item.bg : item.accent }}
                aria-hidden="true"
              />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <span className="mx-0.5 h-4 w-px bg-tva-border" aria-hidden="true" />

      <button
        type="button"
        onClick={toggleMode}
        aria-label={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
        title={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-tva-text transition-colors hover:bg-tva-panel focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent"
      >
        {mode === 'dark' ? (
          <>
            <Sun className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
            <span className="hidden sm:inline">Light</span>
          </>
        ) : (
          <>
            <Moon className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
            <span className="hidden sm:inline">Dark</span>
          </>
        )}
      </button>
    </div>
  );
};
