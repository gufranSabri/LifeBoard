import { useEffect, useRef } from 'react'
import { Group, Rect, Transformer } from 'react-konva'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { setObjectRect, removeObjectRect } from './objectRectRegistry'

export interface BaseObjectProps {
  id: string
  x: number
  y: number
  w: number
  h: number
  selected: boolean
  draggable?: boolean
  /** When false, selection shows a plain highlight border only — no
   * Transformer/resize handles. Use for item types with a fixed size
   * (e.g. post-its). Defaults to true. */
  resizable?: boolean
  minWidth?: number
  minHeight?: number
  cornerRadius?: number
  /** Fill for the object's own box. Defaults to fully transparent — the
   * base primitive is just a resizable/draggable/connectable region;
   * concrete item types render their own visuals as children. */
  fill?: string
  /** Receives whether a selection-modifier (shift) was held, so the caller
   * can add to the selection instead of replacing it. */
  onSelect?: (additive: boolean) => void
  onDblClick?: () => void
  /** Reports the drag delta alongside the final position, so callers holding
   * a multi-item selection can move every other selected item by the same
   * amount. */
  onDragEnd?: (x: number, y: number, dx: number, dy: number) => void
  onDragMove?: (dx: number, dy: number) => void
  onResize?: (x: number, y: number, w: number, h: number) => void
  children?: React.ReactNode
}

// The primitive every canvas item type is built on. Owns:
//  - position (drag; the Konva node's x/y is always seeded from props each
//    render, and onDragEnd reports the node's final position upward for the
//    caller to commit — so Konva's node state is reconciled back to the
//    data model every render, never left to drift independently)
//  - size (Konva Transformer-driven resize, with the standard
//    scale-normalization: onTransformEnd reads scaleX/scaleY, folds them
//    into width/height, and resets scale to 1 so nothing inside is left
//    visually distorted)
//  - a faint border showing the object's bounds even when its fill is
//    transparent (the base/default appearance)
//  - live publication of its current rect to objectRectRegistry, so
//    LineShape endpoints attached to this object can track it every frame,
//    including mid-drag/mid-resize, not just after a commit
//
// Concrete item types (post-it, text, todo, ...) render through this,
// passing their own content as `children` — composition stands in for
// "inheritance" here, which is the idiomatic React equivalent.
export function BaseObject({
  id,
  x,
  y,
  w,
  h,
  selected,
  draggable = true,
  resizable = true,
  minWidth = 40,
  minHeight = 40,
  cornerRadius = 6,
  fill = 'transparent',
  onSelect,
  onDblClick,
  onDragEnd,
  onDragMove,
  onResize,
  children
}: BaseObjectProps): JSX.Element {
  const groupRef = useRef<Konva.Group>(null)
  const rectRef = useRef<Konva.Rect>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  // Where this node sat when the current drag began — the origin every
  // delta reported to the caller is measured from.
  const dragOrigin = useRef<{ x: number; y: number } | null>(null)

  // Publish the live rect on every geometry change (props-driven, i.e.
  // post-commit) so attached lines have a value even before any drag/resize
  // happens this session.
  useEffect(() => {
    setObjectRect(id, { x, y, w, h })
    return () => removeObjectRect(id)
  }, [id, x, y, w, h])

  // Re-sync the Transformer's cached selection outline whenever the node is
  // (re)selected OR whenever its geometry changes while already selected.
  // Konva's Transformer only auto-recomputes its bounding box in response to
  // its OWN drag/transform gestures on the node — it does NOT notice when a
  // node's width/height/position change for some other reason (e.g. our
  // onTransformEnd resetting scale back to 1 and letting the next React
  // render supply new w/h props). Without forceUpdate() here, the outline
  // visibly lags one step behind the actual box after a resize, until
  // deselecting and reselecting forces Konva to re-measure.
  useEffect(() => {
    if (!selected || !resizable || !transformerRef.current || !groupRef.current) return
    transformerRef.current.nodes([groupRef.current])
    transformerRef.current.forceUpdate()
    transformerRef.current.getLayer()?.batchDraw()
  }, [selected, resizable, x, y, w, h])

  function handleClick(e: KonvaEventObject<MouseEvent>): void {
    // Shift (or Cmd/Ctrl) extends the selection rather than replacing it.
    const evt = e.evt as MouseEvent | undefined
    onSelect?.(Boolean(evt?.shiftKey || evt?.metaKey || evt?.ctrlKey))
  }

  function handleDragStart(): void {
    dragOrigin.current = { x, y }
  }

  function handleDragMove(): void {
    const node = groupRef.current
    if (!node) return
    // Live update while dragging: publish so lines follow smoothly, but do
    // not touch the board store yet — that only happens on drag end.
    setObjectRect(id, { x: node.x(), y: node.y(), w, h })
    const origin = dragOrigin.current
    if (origin) onDragMove?.(node.x() - origin.x, node.y() - origin.y)
  }

  function handleDragEnd(e: KonvaEventObject<DragEvent>): void {
    const node = e.target as Konva.Group
    const nextX = node.x()
    const nextY = node.y()
    const origin = dragOrigin.current ?? { x, y }
    dragOrigin.current = null
    onDragEnd?.(nextX, nextY, nextX - origin.x, nextY - origin.y)
    // The next render will re-seed the node position from props (x, y), so
    // no manual reset-to-origin is needed here (unlike a delta-based model)
    // — but we do keep the registry authoritative immediately rather than
    // waiting a render tick.
    setObjectRect(id, { x: nextX, y: nextY, w, h })
  }

  function handleTransformEnd(): void {
    const node = groupRef.current
    if (!node) return

    // Standard Transformer normalization: fold the scale Konva applied
    // during the gesture into explicit width/height, then reset scale to 1
    // so nothing inside (text, borders) ends up visually stretched.
    const scaleX = node.scaleX()
    const scaleY = node.scaleY()
    node.scaleX(1)
    node.scaleY(1)

    const nextW = Math.max(minWidth, w * scaleX)
    const nextH = Math.max(minHeight, h * scaleY)
    const nextX = node.x()
    const nextY = node.y()

    // Apply the new size to the actual Rect immediately, imperatively.
    // Without this, the Rect's width/height stay bound to the OLD `w`/`h`
    // props until the async onResize round-trip resolves and React
    // re-renders — during that gap Konva has already reset scale to 1, so
    // the shape visibly snaps back to its pre-resize size and only jumps to
    // the new size once the promise resolves (or not at all if a second
    // resize starts before the first commit round-trips, compounding off
    // the stale base). Setting it here keeps the visual result immediate
    // and correct regardless of IPC timing.
    rectRef.current?.width(nextW)
    rectRef.current?.height(nextH)
    node.getLayer()?.batchDraw()

    onResize?.(nextX, nextY, nextW, nextH)
    setObjectRect(id, { x: nextX, y: nextY, w: nextW, h: nextH })
  }

  return (
    <>
      <Group
        ref={groupRef}
        x={x}
        y={y}
        draggable={draggable}
        onClick={handleClick}
        onTap={handleClick}
        onDblClick={onDblClick}
        onDblTap={onDblClick}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onTransformEnd={handleTransformEnd}
      >
        <Rect
          ref={rectRef}
          width={w}
          height={h}
          fill={fill}
          stroke={selected ? '#007acc' : 'rgba(255,255,255,0.16)'}
          strokeWidth={selected ? 2 : 1}
          cornerRadius={cornerRadius}
        />
        {children}
      </Group>
      {selected && resizable && (
        <Transformer
          ref={transformerRef}
          rotateEnabled={false}
          borderStroke="#007acc"
          anchorStroke="#007acc"
          anchorFill="#ffffff"
          anchorSize={8}
          keepRatio={false}
          boundBoxFunc={(oldBox, newBox) => {
            // newBox width/height are in STAGE (screen) pixels, already
            // multiplied by the canvas's own pan/zoom scale — comparing them
            // directly against minWidth/minHeight (canvas-space units) is an
            // apples-to-oranges comparison once the user has zoomed the
            // canvas away from 1:1, which caused resizes to be silently
            // rejected/inconsistent at non-default zoom levels. Compare the
            // ratio against the node's own current stage-space size instead,
            // which is scale-invariant.
            const stage = groupRef.current?.getStage()
            const canvasScale = stage?.scaleX() || 1
            const minStageWidth = minWidth * canvasScale
            const minStageHeight = minHeight * canvasScale
            if (newBox.width < minStageWidth || newBox.height < minStageHeight) return oldBox
            return newBox
          }}
        />
      )}
    </>
  )
}
