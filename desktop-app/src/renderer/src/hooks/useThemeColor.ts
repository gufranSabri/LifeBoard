import { useEffect, useState } from 'react'
import { useSettingsStore } from '@renderer/state/settingsStore'

function resolveCssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

// Resolves a CSS custom property to its live computed value, re-reading whenever
// the theme changes — needed because Konva's canvas draw calls can't read CSS vars directly.
export function useThemeColor(varName: string): string {
  const theme = useSettingsStore((s) => s.theme)
  const [color, setColor] = useState(() => resolveCssVar(varName))

  useEffect(() => {
    // theme attribute is applied synchronously by settingsStore before this runs,
    // but wait a frame to be safe since it's a DOM attribute write.
    const id = requestAnimationFrame(() => setColor(resolveCssVar(varName)))
    return () => cancelAnimationFrame(id)
  }, [varName, theme])

  return color
}
