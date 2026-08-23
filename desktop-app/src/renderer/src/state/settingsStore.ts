import { create } from 'zustand'

export type Theme = 'dark' | 'light'
export type TextSize = 'small' | 'medium' | 'large'

interface SettingsState {
  theme: Theme
  textSize: TextSize
  zoomLevel: number
  setTheme: (theme: Theme) => void
  setTextSize: (size: TextSize) => void
  setZoomLevel: (zoom: number) => void
}

const FONT_SCALE: Record<TextSize, number> = {
  small: 0.9,
  medium: 1.0,
  large: 1.15
}

function applyThemeToDom(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme)
}

function applyFontScaleToDom(size: TextSize): void {
  document.documentElement.style.setProperty('--lb-font-scale', String(FONT_SCALE[size]))
}

export const useSettingsStore = create<SettingsState>((set) => ({
  theme: 'dark',
  textSize: 'medium',
  zoomLevel: 1,

  setTheme: (theme) => {
    applyThemeToDom(theme)
    set({ theme })
  },
  setTextSize: (size) => {
    applyFontScaleToDom(size)
    set({ textSize: size })
  },
  setZoomLevel: (zoom) => set({ zoomLevel: zoom })
}))

// Apply initial theme/text-size on module load.
applyThemeToDom(useSettingsStore.getState().theme)
applyFontScaleToDom(useSettingsStore.getState().textSize)
