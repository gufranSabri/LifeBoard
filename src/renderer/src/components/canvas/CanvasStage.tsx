import { useEffect, useRef, useState } from 'react'
import { Stage, Layer } from 'react-konva'
import { useCanvasPanZoom } from '@renderer/hooks/useCanvasPanZoom'
import { DotGridBackground } from './DotGridBackground'
import styles from './CanvasStage.module.css'

interface Props {
  isActive?: boolean
  children?: React.ReactNode
}

export function CanvasStage({ isActive = true, children }: Props): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const { transform, isPanning, handleWheel, handlePointerDown, handlePointerMove, handlePointerUp } =
    useCanvasPanZoom()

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

  return (
    <div
      ref={containerRef}
      className={styles.stageContainer}
      style={{ cursor: isPanning ? 'grabbing' : 'default' }}
    >
      {size.width > 0 && size.height > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <Layer listening={false}>
            <DotGridBackground transform={transform} width={size.width} height={size.height} />
          </Layer>
          <Layer x={transform.x} y={transform.y} scaleX={transform.scale} scaleY={transform.scale}>
            {children}
          </Layer>
        </Stage>
      )}
    </div>
  )
}
