import { Shape } from 'react-konva'
import type Konva from 'konva'
import { useThemeColor } from '@renderer/hooks/useThemeColor'

interface Props {
  width: number
  height: number
}

const GRID_SPACING = 24
const MAJOR_EVERY = 5
const DOT_RADIUS = 1
const DOT_RADIUS_MAJOR = 1.5

// A fixed, screen-space dot pattern — deliberately ignores pan/zoom entirely
// (no `transform` input) so it reads as a static background texture behind
// the canvas rather than canvas-space grid lines. Spacing and dot size are
// constant in real screen pixels regardless of what the user does to the
// viewport.
export function DotGridBackground({ width, height }: Props): JSX.Element {
  const dotColor = useThemeColor('--lb-grid-dot')
  const dotColorMajor = useThemeColor('--lb-grid-dot-major')

  return (
    <Shape
      listening={false}
      sceneFunc={(context, shape) => {
        const ctx = context as unknown as CanvasRenderingContext2D

        for (let gx = 0; gx <= width; gx += GRID_SPACING) {
          for (let gy = 0; gy <= height; gy += GRID_SPACING) {
            const col = Math.round(gx / GRID_SPACING)
            const row = Math.round(gy / GRID_SPACING)
            const isMajor = col % MAJOR_EVERY === 0 && row % MAJOR_EVERY === 0
            ctx.beginPath()
            ctx.arc(gx, gy, isMajor ? DOT_RADIUS_MAJOR : DOT_RADIUS, 0, Math.PI * 2)
            ctx.fillStyle = isMajor ? dotColorMajor : dotColor
            ctx.fill()
          }
        }

        context.fillStrokeShape(shape as unknown as Konva.Shape)
      }}
    />
  )
}
