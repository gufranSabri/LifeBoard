import { useEffect, useRef } from 'react'
import { Circle, Group, Line, Text } from 'react-konva'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { BaseObject } from '../primitives/BaseObject'
import type { TimelineLinkItem, Timeline } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore, TIMELINE_TAB_ID } from '@renderer/state/uiStore'
import { useBoardHistory } from '@renderer/hooks/useBoardHistory'

interface Props {
  item: TimelineLinkItem
  timeline: Timeline | undefined
  /** Called on every pill click (not drag) — connector-mode source/target
   * picking happens here, same as any other item. */
  onClick: (additive: boolean) => void
  /** Moves every OTHER selected item by the same delta (multi-select drag). */
  onGroupDragEnd?: (dx: number, dy: number) => void
}

const FONT_SIZE = 13
const PADDING_LEFT = 32 // room for the branch glyph
const PADDING_RIGHT = 16
const HEIGHT = 34
const MIN_WIDTH = 110
const GO_BUTTON_GAP = 8
const GO_BUTTON_RADIUS = 10

// A small pill/chip linking to a Timeline — same two-entry-points
// relationship BoardLinkNode has with a Board (sidebar/TimelineBoard list,
// or a pill on some board's canvas), but deliberately styled differently
// (violet fill, branch glyph instead of a status dot, no status cycling)
// so the two pill types can never be confused at a glance. Clicking the
// pill body only selects it; a separate "Go" button opens TimelineBoard
// and scrolls/highlights this specific timeline there (all timelines share
// one pseudo-tab, so the tab alone can't say which one).
export function TimelineLinkNode({ item, timeline, onClick, onGroupDragEnd }: Props): JSX.Element {
  const moveItem = useBoardStore((s) => s.moveItem)
  const resizeItem = useBoardStore((s) => s.resizeItem)
  const { commit } = useBoardHistory()
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)
  const armedTool = useUiStore((s) => s.armedTool)
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusTimeline = useUiStore((s) => s.requestFocusTimeline)
  const selected = selectedItemIds.includes(item.id)
  const didDrag = useRef(false)
  const textRef = useRef<Konva.Text>(null)

  const name = timeline?.name ?? '(deleted timeline)'

  // Auto-fit width to the label — same measure-and-persist approach as
  // BoardLinkNode (see its comment for why this reads Konva's own text
  // measurement, deferred a frame, rather than DOM canvas measureText).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const measured = textRef.current?.getTextWidth() ?? 0
      const nextW = Math.max(MIN_WIDTH, measured + PADDING_LEFT + PADDING_RIGHT)
      if (Math.abs(nextW - item.w) > 0.5) {
        void resizeItem(item.id, item.x, item.y, nextW, HEIGHT)
      }
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  function handleGoButtonClick(e: KonvaEventObject<MouseEvent>): void {
    e.cancelBubble = true // don't also trigger the pill's own onClick
    if (!timeline) return
    openTab(TIMELINE_TAB_ID)
    requestFocusTimeline(timeline.id)
  }

  return (
    <>
      <BaseObject
        id={item.id}
        x={item.x}
        y={item.y}
        w={item.w}
        h={item.h}
        fill="#3a2d5c"
        cornerRadius={item.h / 2}
        selected={selected && armedTool?.kind !== 'connector'}
        draggable={armedTool?.kind !== 'connector'}
        resizable={false}
        minWidth={MIN_WIDTH}
        minHeight={HEIGHT}
        onSelect={(additive) => {
          onClick(additive)
          didDrag.current = false
        }}
        onDragEnd={(x, y, dx, dy) => {
          didDrag.current = true
          commit(item.boardId, () => {
            void moveItem(item.id, x, y)
            onGroupDragEnd?.(dx, dy)
          })
        }}
      >
        {/* Small branch glyph in place of BoardLinkNode's status dot — two
            short lines forking from one, reading as "timeline" at a glance. */}
        <Group x={12} y={item.h / 2} listening={false}>
          <Line points={[0, -5, 0, 1]} stroke="#c9a8ff" strokeWidth={1.5} lineCap="round" />
          <Line points={[0, 1, -4, 6]} stroke="#c9a8ff" strokeWidth={1.5} lineCap="round" />
          <Line points={[0, 1, 4, 6]} stroke="#c9a8ff" strokeWidth={1.5} lineCap="round" />
        </Group>
        <Text
          ref={textRef}
          x={PADDING_LEFT}
          y={0}
          width={item.w - PADDING_LEFT - PADDING_RIGHT}
          height={item.h}
          text={name}
          fontSize={FONT_SIZE}
          fill="#e5d8ff"
          align="left"
          verticalAlign="middle"
          listening={false}
        />
      </BaseObject>

      {/* Small circular "Go" button, placed just outside the pill so
          clicking it never also triggers the pill's own selection click. */}
      <Group
        x={item.x + item.w + GO_BUTTON_GAP + GO_BUTTON_RADIUS}
        y={item.y + item.h / 2}
        onClick={handleGoButtonClick}
        onTap={handleGoButtonClick}
      >
        <Circle radius={GO_BUTTON_RADIUS} fill="#8957e5" stroke="#c9a8ff" strokeWidth={1} />
        <Text
          text="→"
          fontSize={12}
          fill="#ffffff"
          width={GO_BUTTON_RADIUS * 2}
          height={GO_BUTTON_RADIUS * 2}
          x={-GO_BUTTON_RADIUS}
          y={-GO_BUTTON_RADIUS}
          align="center"
          verticalAlign="middle"
          listening={false}
        />
      </Group>
    </>
  )
}

export { HEIGHT as TIMELINE_PILL_HEIGHT, MIN_WIDTH as TIMELINE_PILL_MIN_WIDTH }
