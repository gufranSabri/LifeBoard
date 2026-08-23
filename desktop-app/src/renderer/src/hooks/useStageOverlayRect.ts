import type { CanvasTransform } from './useCanvasPanZoom'
import type { Rect } from '../components/canvas/primitives/geometry'

export interface Viewport {
  transform: CanvasTransform
  containerRect: { top: number; left: number } | null
}

export interface OverlayRect {
  // Position RELATIVE to the canvas container (not the screen), so overlays
  // can be absolutely positioned inside a clipping wrapper and therefore get
  // cropped at the canvas edge instead of painting over the sidebar/header.
  top: number
  left: number
  // Unscaled, canvas-space width/height. Consumers should size their content
  // in these natural units and apply `scale` via a single CSS transform
  // (transform-origin: top left) — never multiply width/height by scale AND
  // apply a second zoom/transform, which double-scales.
  width: number
  height: number
  scale: number
}

// Pure computation (no refs into the Konva tree): converts a canvas-space
// rect into a container-relative position + scale using the current viewport
// transform. Called from components that are siblings of <Stage>, never
// from inside it — portaling DOM into the Konva fiber tree crashes
// react-konva's reconciler.
//
// The result is relative to the stage container's own top-left, matching the
// Konva layer's transform exactly, so an overlay placed with these
// coordinates tracks its shape while staying inside the canvas viewport's
// bounds (which is what lets `overflow: hidden` on the wrapper clip it).
export function computeOverlayRect(viewport: Viewport, rect: Rect): OverlayRect | null {
  if (!viewport.containerRect) return null
  const { transform } = viewport
  return {
    top: transform.y + rect.y * transform.scale,
    left: transform.x + rect.x * transform.scale,
    width: rect.w,
    height: rect.h,
    scale: transform.scale
  }
}
