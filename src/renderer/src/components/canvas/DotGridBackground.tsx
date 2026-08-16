import { Shape } from 'react-konva'
import type Konva from 'konva'
import type { CanvasTransform } from '@renderer/hooks/useCanvasPanZoom'
import { useThemeColor } from '@renderer/hooks/useThemeColor'

interface Props {
  transform: CanvasTransform
  width: number
  height: number
}

const GRID_SPACING = 24
const MAJOR_EVERY = 5

export function DotGridBackground({ transform, width, height }: Props): JSX.Element {
  const dotColor = useThemeColor('--lb-grid-dot')
  const dotColorMajor = useThemeColor('--lb-grid-dot-major')

  return (
    <Shape
      listening={false}
      sceneFunc={(context, shape) => {
        const { x, y, scale } = transform
        const spacing = GRID_SPACING

        const startX = Math.floor(-x / scale / spacing) * spacing
        const startY = Math.floor(-y / scale / spacing) * spacing
        const endX = startX + width / scale + spacing
        const endY = startY + height / scale + spacing

        const ctx = context as unknown as CanvasRenderingContext2D
        const dotRadius = Math.max(0.6, Math.min(1.6, 1 / scale))

        for (let gx = startX; gx <= endX; gx += spacing) {
          for (let gy = startY; gy <= endY; gy += spacing) {
            const col = Math.round(gx / spacing)
            const row = Math.round(gy / spacing)
            const isMajor = col % MAJOR_EVERY === 0 && row % MAJOR_EVERY === 0
            ctx.beginPath()
            ctx.arc(gx, gy, isMajor ? dotRadius * 1.5 : dotRadius, 0, Math.PI * 2)
            ctx.fillStyle = isMajor ? dotColorMajor : dotColor
            ctx.fill()
          }
        }

        context.fillStrokeShape(shape as unknown as Konva.Shape)
      }}
    />
  )
}
