import { Arrow, Group, Line } from 'react-konva'
import { useObjectRect } from './objectRectRegistry'
import { closestBoundaryPoint, rectCenter, type Point } from './geometry'

export type LineStyle = 'straight' | 'curved' | 'elbow'

// A line endpoint is either a fixed canvas-space point, or a reference to a
// BaseObject — in which case the actual point is derived every render as
// the closest point on that object's current boundary facing the other
// endpoint (see objectRectRegistry / closestBoundaryPoint). This is the
// "whole-object auto anchor" model: no fixed per-side connection points,
// just live boundary-facing recomputation, so a line naturally re-enters
// from whichever side makes sense as either end moves.
export type LineEndpoint = { objectId: string } | { point: Point }

export interface LineShapeProps {
  from: LineEndpoint
  to: LineEndpoint
  style: LineStyle
  selected?: boolean
  stroke?: string
  strokeWidth?: number
  onSelect?: () => void
}

function isObjectEndpoint(e: LineEndpoint): e is { objectId: string } {
  return 'objectId' in e
}

const ARROW_LENGTH = 12
const ARROW_WIDTH = 10

export function LineShape({ from, to, style, selected = false, stroke, strokeWidth = 2, onSelect }: LineShapeProps): JSX.Element {
  // Each endpoint subscribes to its object's live rect unconditionally
  // (useObjectRect accepts null and returns undefined for fixed-point
  // endpoints) — keeps hook call order stable regardless of endpoint kind.
  // Resolution is two-pass: first a "rough hint" per endpoint (its object's
  // center, or its fixed point) so the boundary calculation on the OTHER
  // end has something to aim toward, then the final point for each
  // endpoint is computed against that hint.
  const fromRect = useObjectRect(isObjectEndpoint(from) ? from.objectId : null)
  const toRect = useObjectRect(isObjectEndpoint(to) ? to.objectId : null)

  const fromHint = isObjectEndpoint(from) ? (fromRect ? rectCenter(fromRect) : { x: 0, y: 0 }) : from.point
  const toHint = isObjectEndpoint(to) ? (toRect ? rectCenter(toRect) : { x: 0, y: 0 }) : to.point

  const fromPoint = isObjectEndpoint(from) ? (fromRect ? closestBoundaryPoint(fromRect, toHint) : toHint) : from.point
  const toPoint = isObjectEndpoint(to) ? (toRect ? closestBoundaryPoint(toRect, fromHint) : fromHint) : to.point

  const colorVar = stroke ?? '#969696'
  const points = buildPoints(fromPoint, toPoint, style)

  const commonProps = {
    stroke: colorVar,
    strokeWidth: selected ? strokeWidth + 1 : strokeWidth,
    hitStrokeWidth: 14,
    onClick: onSelect,
    onTap: onSelect,
    lineCap: 'round' as const,
    lineJoin: 'round' as const
  }

  return (
    <Group>
      <Arrow
        points={points}
        bezier={style === 'curved'}
        pointerLength={ARROW_LENGTH}
        pointerWidth={ARROW_WIDTH}
        fill={colorVar}
        {...commonProps}
      />
      {selected && (
        <Line
          points={points}
          stroke="#007acc"
          strokeWidth={strokeWidth + 4}
          opacity={0.25}
          lineCap="round"
          lineJoin="round"
          listening={false}
        />
      )}
    </Group>
  )
}

function buildPoints(from: Point, to: Point, style: LineStyle): number[] {
  switch (style) {
    case 'straight':
      return [from.x, from.y, to.x, to.y]

    case 'elbow': {
      // Single 90° jog at the horizontal or vertical midpoint, whichever
      // axis has the larger separation — a simple, predictable default
      // without per-connector manual waypoint editing.
      const dx = Math.abs(to.x - from.x)
      const dy = Math.abs(to.y - from.y)
      if (dx >= dy) {
        const midX = (from.x + to.x) / 2
        return [from.x, from.y, midX, from.y, midX, to.y, to.x, to.y]
      }
      const midY = (from.y + to.y) / 2
      return [from.x, from.y, from.x, midY, to.x, midY, to.x, to.y]
    }

    case 'curved': {
      // Control points offset from the straight-line midpoint,
      // perpendicular to the from->to direction, scaled by distance so
      // longer connectors curve more without manual control-point editing.
      const dx = to.x - from.x
      const dy = to.y - from.y
      const dist = Math.hypot(dx, dy) || 1
      const nx = -dy / dist
      const ny = dx / dist
      const bend = Math.min(60, dist * 0.25)

      const c1 = { x: from.x + dx * 0.33 + nx * bend, y: from.y + dy * 0.33 + ny * bend }
      const c2 = { x: from.x + dx * 0.66 + nx * bend, y: from.y + dy * 0.66 + ny * bend }

      return [from.x, from.y, c1.x, c1.y, c2.x, c2.y, to.x, to.y]
    }
  }
}
