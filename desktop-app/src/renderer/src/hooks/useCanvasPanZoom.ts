import { useCallback, useEffect, useRef, useState } from 'react'
import type { KonvaEventObject } from 'konva/lib/Node'

export interface CanvasTransform {
  x: number
  y: number
  scale: number
}

const MIN_SCALE = 0.1
const MAX_SCALE = 4
const PAN_ANIMATION_MS = 350

// Zoom factor per mouse-wheel notch (Cmd/Ctrl + wheel).
const WHEEL_ZOOM_STEP = 1.06
// Maps a trackpad pinch's raw deltaY into a scale multiplier via exp().
const PINCH_ZOOM_SENSITIVITY = 0.01
// A wheel event in DOM_DELTA_LINE mode reports whole lines rather than
// pixels; scale them up so a mouse notch pans a comparable distance to a
// trackpad swipe instead of creeping.
const LINE_HEIGHT_PX = 16

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

// Ease-out cubic — starts fast, settles gently at the destination.
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

export interface MarqueeRect {
  x: number
  y: number
  w: number
  h: number
}

export function useCanvasPanZoom(
  initial: CanvasTransform = { x: 0, y: 0, scale: 1 },
  viewportSize: { width: number; height: number } = { width: 0, height: 0 },
  // Called on marquee release with the final canvas-space rect (or null for
  // a click that never became a drag), plus whether shift was held at the
  // start so the caller can add to the existing selection.
  onMarqueeEnd?: (rect: MarqueeRect | null, additive: boolean) => void
): {
  transform: CanvasTransform
  isPanning: boolean
  marqueeRect: MarqueeRect | null
  handleWheel: (evt: WheelEvent, pointer: { x: number; y: number }) => void
  handlePointerDown: (e: KonvaEventObject<PointerEvent>) => void
  handlePointerMove: (e: KonvaEventObject<PointerEvent>) => void
  handlePointerUp: () => void
  toCanvasPoint: (screenX: number, screenY: number) => { x: number; y: number }
  zoomBy: (factor: number) => void
  resetZoom: () => void
  panToRect: (rect: { x: number; y: number; w: number; h: number }) => void
} {
  const [transform, setTransform] = useState<CanvasTransform>(initial)
  const [isPanning, setIsPanning] = useState(false)
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null)
  // Mirrors marqueeRect so pointerup can read the gesture's true final value
  // even when the last move hasn't been committed to state yet.
  const marqueeRectRef = useRef<MarqueeRect | null>(null)
  const marqueeStart = useRef<{ x: number; y: number; additive: boolean } | null>(null)
  // Held in a ref so pointerup doesn't need the callback in its dep array
  // (which would rebind the handler on every parent render).
  const onMarqueeEndRef = useRef(onMarqueeEnd)
  useEffect(() => {
    onMarqueeEndRef.current = onMarqueeEnd
  }, [onMarqueeEnd])
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const spacePressed = useRef(false)

  // Space-to-pan. CanvasStage sets a body dataset flag for cursor styling,
  // but this hook needs the state itself — without these listeners
  // `spacePressed` stayed false forever and space+drag never panned.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code !== 'Space') return
      const target = e.target as HTMLElement | null
      // Don't steal the spacebar from someone typing.
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return
      }
      spacePressed.current = true
    }
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'Space') spacePressed.current = false
    }
    // Releasing the key while the window is unfocused would otherwise leave
    // the flag stuck on.
    const onBlur = (): void => {
      spacePressed.current = false
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])
  const panAnimationFrame = useRef<number | null>(null)
  const latestTransform = useRef(transform)
  useEffect(() => {
    latestTransform.current = transform
  }, [transform])

  // Wheel handling, with zoom always requested EXPLICITLY:
  //
  //  - Cmd/Ctrl + wheel → zoom (mouse)
  //  - trackpad pinch   → zoom; the platform synthesizes ctrlKey for pinch,
  //    so it arrives here as the same signal (there is no pinch event)
  //  - anything else    → pan (mouse wheel and trackpad two-finger scroll alike)
  //
  // Everything panning by default is what makes this robust. The previous
  // version had to *guess* whether a bare wheel event came from a mouse or a
  // trackpad, using delta magnitude — and since a single physical swipe's
  // deltas ramp up and tail off, that guess flipped mid-gesture and the
  // canvas appeared to pan and zoom at once. With zoom requested explicitly
  // there is nothing left to infer, so no gesture can be misread.
  //
  // Takes a raw DOM WheelEvent plus an already-resolved pointer position
  // (container-relative) rather than a Konva event: the listener is attached
  // to the stage CONTAINER, not the Konva Stage, so that wheeling over an
  // HTML overlay (to-do card, text editor, post-it) pans/zooms the canvas
  // too. Bound to the Stage, those overlays swallowed the event and the
  // canvas froze under the cursor.
  const handleWheel = useCallback((evt: WheelEvent, pointer: { x: number; y: number }) => {
    evt.preventDefault()

    // metaKey is Cmd on macOS; ctrlKey covers both the Windows/Linux
    // modifier and the synthesized pinch flag.
    const wantsZoom = evt.ctrlKey || evt.metaKey
    // Trackpad pinch vs. a held modifier: pinch always reports pixel deltas,
    // and its continuous fine-grained values need the exponential curve,
    // while a wheel notch under Cmd wants one fixed step per click.
    const isPinch = evt.ctrlKey && evt.deltaMode === 0 && !evt.metaKey

    if (!wantsZoom) {
      // Line-mode deltas count lines, not pixels — scale them so a mouse
      // notch pans a sensible distance. Panning is a screen-space
      // translation, so no division by scale.
      const unit = evt.deltaMode === 0 ? 1 : LINE_HEIGHT_PX
      setTransform((prev) => ({
        ...prev,
        x: prev.x - evt.deltaX * unit,
        y: prev.y - evt.deltaY * unit
      }))
      return
    }

    setTransform((prev) => {
      // Pinch deltas are continuous and much finer than wheel notches, so
      // they get an exponential mapping off the raw delta; wheel notches keep
      // a fixed step per click.
      const newScale = isPinch
        ? clampScale(prev.scale * Math.exp(-evt.deltaY * PINCH_ZOOM_SENSITIVITY))
        : clampScale(evt.deltaY > 0 ? prev.scale / WHEEL_ZOOM_STEP : prev.scale * WHEEL_ZOOM_STEP)

      // Anchor the zoom at the pointer: the canvas point under the cursor
      // must stay under the cursor afterwards.
      const pointTo = {
        x: (pointer.x - prev.x) / prev.scale,
        y: (pointer.y - prev.y) / prev.scale
      }

      return {
        scale: newScale,
        x: pointer.x - pointTo.x * newScale,
        y: pointer.y - pointTo.y * newScale
      }
    })
  }, [])

  const handlePointerDown = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      const isMiddleButton = e.evt.button === 1
      const isPrimaryButton = e.evt.button === 0
      const clickedOnEmpty = e.target === e.target.getStage()

      // The canvas is always in select mode now (no pan/select toggle), so a
      // primary drag on empty canvas always marquees. Panning is reached by
      // the middle mouse button, space+drag, or a trackpad two-finger scroll
      // (handled in handleWheel).
      const wantsPan = isMiddleButton || (clickedOnEmpty && spacePressed.current)

      const wantsMarquee = clickedOnEmpty && isPrimaryButton && !wantsPan

      if (wantsPan) {
        setIsPanning(true)
        panStart.current = {
          x: e.evt.clientX,
          y: e.evt.clientY,
          tx: transform.x,
          ty: transform.y
        }
        return
      }

      if (wantsMarquee) {
        const stage = e.target.getStage()
        const pointer = stage?.getPointerPosition()
        if (!pointer) return
        const origin = {
          x: (pointer.x - transform.x) / transform.scale,
          y: (pointer.y - transform.y) / transform.scale
        }
        marqueeStart.current = { ...origin, additive: e.evt.shiftKey }
        const initial = { x: origin.x, y: origin.y, w: 0, h: 0 }
        marqueeRectRef.current = initial
        setMarqueeRect(initial)
      }
    },
    [transform.x, transform.y, transform.scale]
  )

  const handlePointerMove = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      if (panStart.current) {
        const dx = e.evt.clientX - panStart.current.x
        const dy = e.evt.clientY - panStart.current.y
        setTransform((prev) => ({
          ...prev,
          x: panStart.current!.tx + dx,
          y: panStart.current!.ty + dy
        }))
        return
      }

      const start = marqueeStart.current
      if (!start) return
      const stage = e.target.getStage()
      const pointer = stage?.getPointerPosition()
      if (!pointer) return
      const current = {
        x: (pointer.x - transform.x) / transform.scale,
        y: (pointer.y - transform.y) / transform.scale
      }
      // Normalized so dragging up/left produces a positive-size rect.
      const next = {
        x: Math.min(start.x, current.x),
        y: Math.min(start.y, current.y),
        w: Math.abs(current.x - start.x),
        h: Math.abs(current.y - start.y)
      }
      marqueeRectRef.current = next
      setMarqueeRect(next)
    },
    [transform.x, transform.y, transform.scale]
  )

  const handlePointerUp = useCallback(() => {
    setIsPanning(false)
    panStart.current = null

    const start = marqueeStart.current
    // Read from the ref, not from `marqueeRect` state: the last pointermove
    // of a gesture can land in the same frame as pointerup, leaving the
    // state value a step behind while the ref is always current.
    const finalRect = marqueeRectRef.current
    if (start && finalRect) {
      // Ignore micro-drags: a plain click on empty canvas should deselect,
      // not run a zero-area marquee that selects nothing anyway.
      const isRealDrag = finalRect.w > 3 || finalRect.h > 3
      onMarqueeEndRef.current?.(isRealDrag ? finalRect : null, start.additive)
    }
    marqueeStart.current = null
    marqueeRectRef.current = null
    setMarqueeRect(null)
  }, [])

  const toCanvasPoint = useCallback(
    (screenX: number, screenY: number) => ({
      x: (screenX - transform.x) / transform.scale,
      y: (screenY - transform.y) / transform.scale
    }),
    [transform]
  )

  // Zoom centered on the viewport's own center point — used by toolbar
  // +/- buttons, which have no cursor position to anchor to (unlike wheel
  // zoom, which anchors to the pointer).
  const zoomBy = useCallback(
    (factor: number) => {
      setTransform((prev) => {
        const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor))
        const centerX = viewportSize.width / 2
        const centerY = viewportSize.height / 2
        const centerPointTo = {
          x: (centerX - prev.x) / prev.scale,
          y: (centerY - prev.y) / prev.scale
        }
        return {
          scale: newScale,
          x: centerX - centerPointTo.x * newScale,
          y: centerY - centerPointTo.y * newScale
        }
      })
    },
    [viewportSize.width, viewportSize.height]
  )

  const resetZoom = useCallback(() => {
    setTransform((prev) => {
      const centerX = viewportSize.width / 2
      const centerY = viewportSize.height / 2
      const centerPointTo = {
        x: (centerX - prev.x) / prev.scale,
        y: (centerY - prev.y) / prev.scale
      }
      return {
        scale: 1,
        x: centerX - centerPointTo.x,
        y: centerY - centerPointTo.y
      }
    })
  }, [viewportSize.width, viewportSize.height])

  // Centers the viewport on a canvas-space rect (e.g. an item) AND resets
  // zoom to 100%, both easing together in one smooth animated move — used
  // by "jump to this element" (sidebar Canvas list clicks).
  const panToRect = useCallback(
    (rect: { x: number; y: number; w: number; h: number }) => {
      if (panAnimationFrame.current !== null) {
        cancelAnimationFrame(panAnimationFrame.current)
        panAnimationFrame.current = null
      }

      const centerX = viewportSize.width / 2
      const centerY = viewportSize.height / 2
      const itemCenterX = rect.x + rect.w / 2
      const itemCenterY = rect.y + rect.h / 2
      const from = latestTransform.current
      const target = {
        scale: 1,
        x: centerX - itemCenterX,
        y: centerY - itemCenterY
      }
      const startTime = performance.now()

      const step = (now: number): void => {
        const elapsed = now - startTime
        const t = Math.min(1, elapsed / PAN_ANIMATION_MS)
        const eased = easeOutCubic(t)
        setTransform({
          x: from.x + (target.x - from.x) * eased,
          y: from.y + (target.y - from.y) * eased,
          scale: from.scale + (target.scale - from.scale) * eased
        })
        if (t < 1) {
          panAnimationFrame.current = requestAnimationFrame(step)
        } else {
          panAnimationFrame.current = null
        }
      }
      panAnimationFrame.current = requestAnimationFrame(step)
    },
    [viewportSize.width, viewportSize.height]
  )

  useEffect(() => {
    return () => {
      if (panAnimationFrame.current !== null) cancelAnimationFrame(panAnimationFrame.current)
    }
  }, [])

  return {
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
  }
}
