// Shared geometry helpers for the base object and line primitives.

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

// Closest point on a rect's perimeter in the direction of `toward` — this is
// what gives a line "auto anchor" behavior: as the other endpoint moves, the
// point where the line touches this object's boundary updates every render,
// so it always enters from whichever side currently faces the other end.
export function closestBoundaryPoint(rect: Rect, toward: Point): Point {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const dx = toward.x - cx
  const dy = toward.y - cy

  if (dx === 0 && dy === 0) {
    // Degenerate case (toward == center): default to the right edge.
    return { x: rect.x + rect.w, y: cy }
  }

  const halfW = rect.w / 2
  const halfH = rect.h / 2

  // Scale factor to push (dx, dy) out to the rect boundary — the smaller of
  // the two axis-aligned scale factors determines which edge is hit first.
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Infinity
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Infinity
  const scale = Math.min(scaleX, scaleY)

  return {
    x: clamp(cx + dx * scale, rect.x, rect.x + rect.w),
    y: clamp(cy + dy * scale, rect.y, rect.y + rect.h)
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
