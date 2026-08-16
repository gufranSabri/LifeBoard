import { useCallback, useRef, useState } from 'react'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'

export interface CanvasTransform {
  x: number
  y: number
  scale: number
}

const MIN_SCALE = 0.1
const MAX_SCALE = 4

export function useCanvasPanZoom(initial: CanvasTransform = { x: 0, y: 0, scale: 1 }): {
  transform: CanvasTransform
  isPanning: boolean
  handleWheel: (e: KonvaEventObject<WheelEvent>) => void
  handlePointerDown: (e: KonvaEventObject<PointerEvent>) => void
  handlePointerMove: (e: KonvaEventObject<PointerEvent>) => void
  handlePointerUp: () => void
  toCanvasPoint: (screenX: number, screenY: number) => { x: number; y: number }
} {
  const [transform, setTransform] = useState<CanvasTransform>(initial)
  const [isPanning, setIsPanning] = useState(false)
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const spacePressed = useRef(false)

  const handleWheel = useCallback((e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const stage = e.target.getStage() as Konva.Stage | null
    if (!stage) return

    const pointer = stage.getPointerPosition()
    if (!pointer) return

    setTransform((prev) => {
      const scaleBy = 1.06
      const direction = e.evt.deltaY > 0 ? -1 : 1
      const newScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, direction > 0 ? prev.scale * scaleBy : prev.scale / scaleBy)
      )

      const mousePointTo = {
        x: (pointer.x - prev.x) / prev.scale,
        y: (pointer.y - prev.y) / prev.scale
      }

      return {
        scale: newScale,
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale
      }
    })
  }, [])

  const handlePointerDown = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      const isMiddleButton = e.evt.button === 1
      const clickedOnEmpty = e.target === e.target.getStage()
      if (isMiddleButton || (clickedOnEmpty && spacePressed.current)) {
        setIsPanning(true)
        panStart.current = {
          x: e.evt.clientX,
          y: e.evt.clientY,
          tx: transform.x,
          ty: transform.y
        }
      }
    },
    [transform.x, transform.y]
  )

  const handlePointerMove = useCallback((e: KonvaEventObject<PointerEvent>) => {
    if (!panStart.current) return
    const dx = e.evt.clientX - panStart.current.x
    const dy = e.evt.clientY - panStart.current.y
    setTransform((prev) => ({ ...prev, x: panStart.current!.tx + dx, y: panStart.current!.ty + dy }))
  }, [])

  const handlePointerUp = useCallback(() => {
    setIsPanning(false)
    panStart.current = null
  }, [])

  const toCanvasPoint = useCallback(
    (screenX: number, screenY: number) => ({
      x: (screenX - transform.x) / transform.scale,
      y: (screenY - transform.y) / transform.scale
    }),
    [transform]
  )

  return {
    transform,
    isPanning,
    handleWheel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    toCanvasPoint
  }
}
