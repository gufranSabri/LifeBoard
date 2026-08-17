import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Stage, Layer, Rect } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import {
  useCanvasPanZoom,
  type CanvasTransform,
  type MarqueeRect
} from '@renderer/hooks/useCanvasPanZoom'
import { DotGridBackground } from './DotGridBackground'
import styles from './CanvasStage.module.css'

interface Props {
  isActive?: boolean
  children?: React.ReactNode
  onCanvasClick?: (canvasPoint: { x: number; y: number }) => void
  /** Marquee (drag-select) finished — rect is in canvas space, or null if
   * the gesture was a click rather than a real drag. */
  onMarqueeEnd?: (rect: MarqueeRect | null, additive: boolean) => void
  onViewportChange?: (viewport: {
    transform: CanvasTransform
    containerRect: { top: number; left: number } | null
  }) => void
}

// Walks up from the wheel event's target looking for an element that both
// overflows AND still has room to scroll in the direction being wheeled.
//
// The "still has room" part matters: an editor scrolled to its bottom should
// hand the gesture back to the canvas rather than swallowing it, which is
// how nested scroll areas behave everywhere else. Horizontal intent is
// ignored here because none of the overlays scroll horizontally.
function isOverScrollable(
  start: EventTarget | null,
  boundary: HTMLElement,
  deltaY: number
): boolean {
  let node = start instanceof Node ? start : null
  while (node && node !== boundary) {
    if (node instanceof HTMLElement) {
      const style = getComputedStyle(node)
      const scrolls = /(auto|scroll)/.test(style.overflowY)
      const overflows = node.scrollHeight > node.clientHeight + 1
      if (scrolls && overflows) {
        const atTop = node.scrollTop <= 0
        const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1
        if (!((deltaY < 0 && atTop) || (deltaY > 0 && atBottom))) return true
      }
    }
    node = node.parentNode
  }
  return false
}

export interface CanvasStageHandle {
  zoomBy: (factor: number) => void
  resetZoom: () => void
  panToRect: (rect: { x: number; y: number; w: number; h: number }) => void
}

export const CanvasStage = forwardRef<CanvasStageHandle, Props>(function CanvasStage(
  { isActive = true, children, onCanvasClick, onMarqueeEnd, onViewportChange },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const {
    transform,
    isPanning,
    marqueeRect,
    handleWheel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    toCanvasPoint,
    zoomBy,
    resetZoom,
    panToRect
  } = useCanvasPanZoom(undefined, size, onMarqueeEnd)

  useImperativeHandle(ref, () => ({ zoomBy, resetZoom, panToRect }), [zoomBy, resetZoom, panToRect])

  function handleStageClick(e: KonvaEventObject<MouseEvent>): void {
    if (e.target !== e.target.getStage()) return
    if (!onCanvasClick) return
    const stage = e.target.getStage()
    const pointer = stage?.getPointerPosition()
    if (!pointer) return
    onCanvasClick(toCanvasPoint(pointer.x, pointer.y))
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    // Seed synchronously in case this container was laid out before the
    // ResizeObserver attaches (e.g. flex layout still settling), and
    // re-measure whenever `isActive` flips true — a tab hidden via
    // display:none reports a 0x0 box, and toggling display back to visible
    // does not reliably re-fire ResizeObserver in every case.
    const rect = el.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      setSize({ width: rect.width, height: rect.height })
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setSize({ width, height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [isActive])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.code === 'Space') document.body.dataset.spacePanning = 'true'
    }
    const handleKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'Space') delete document.body.dataset.spacePanning
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  // Wheel is bound to the whole canvas VIEW (this container's parent), not
  // the Konva Stage, so that scrolling over an HTML overlay — to-do card,
  // text editor, post-it — still pans/zooms the canvas. Those overlays are
  // siblings of this container stacked above it, so a Stage-bound handler
  // never saw their events and the canvas appeared frozen wherever the
  // cursor happened to rest on a card.
  //
  // Registered natively with { passive: false } because React's onWheel is
  // passive — preventDefault() there is ignored with a console warning, and
  // the app itself would scroll instead.
  useEffect(() => {
    const el = containerRef.current
    const target = el?.parentElement ?? el
    if (!el || !target) return
    const onWheel = (evt: WheelEvent): void => {
      // Yield to genuinely scrollable content inside an overlay (e.g. a text
      // item's editor while it has more text than fits). Panning the canvas
      // out from under someone reading their own note would be worse than
      // the frozen-canvas bug this handler exists to fix.
      if (isOverScrollable(evt.target, target, evt.deltaY)) return

      // Konva's getPointerPosition() is unusable here (the event may never
      // have touched the stage), so resolve the pointer against this
      // container — the same coordinate space the stage's transform uses.
      const box = el.getBoundingClientRect()
      handleWheel(evt, { x: evt.clientX - box.left, y: evt.clientY - box.top })
    }
    target.addEventListener('wheel', onWheel, { passive: false })
    return () => target.removeEventListener('wheel', onWheel)
  }, [handleWheel])

  // Report the current pan/zoom transform + container screen position up to
  // the parent on every change, so sibling HTML overlays (rendered outside
  // this Konva tree) can compute matching screen-space rects for
  // canvas-space item geometry.
  useEffect(() => {
    const containerRect = containerRef.current?.getBoundingClientRect() ?? null
    onViewportChange?.({
      transform,
      containerRect: containerRect ? { top: containerRect.top, left: containerRect.left } : null
    })
  }, [transform, size, onViewportChange])

  const cursor = isPanning ? 'grabbing' : 'default'

  return (
    <div ref={containerRef} className={styles.stageContainer} style={{ cursor }}>
      {size.width > 0 && size.height > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={handleStageClick}
          onTap={handleStageClick}
        >
          <Layer listening={false}>
            <DotGridBackground width={size.width} height={size.height} />
          </Layer>
          <Layer x={transform.x} y={transform.y} scaleX={transform.scale} scaleY={transform.scale}>
            {children}
            {marqueeRect && (
              <Rect
                x={marqueeRect.x}
                y={marqueeRect.y}
                width={marqueeRect.w}
                height={marqueeRect.h}
                fill="rgba(0, 122, 204, 0.12)"
                stroke="#007acc"
                // Divided by scale so the outline stays a constant 1px on
                // screen regardless of how far the canvas is zoomed.
                strokeWidth={1 / transform.scale}
                listening={false}
              />
            )}
          </Layer>
        </Stage>
      )}
    </div>
  )
})
