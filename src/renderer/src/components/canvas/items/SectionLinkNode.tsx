import { useEffect, useRef } from 'react'
import { Circle, Group, Text } from 'react-konva'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { BaseObject } from '../primitives/BaseObject'
import type { SectionActivityStatus, SectionLinkItem, Section } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'

interface Props {
  item: SectionLinkItem
  section: Section | undefined
  /** Called on every pill click (not drag) — connector-mode source/target
   * picking happens here, same as any other item. */
  onClick: (additive: boolean) => void
  /** Moves every OTHER selected item by the same delta (multi-select drag). */
  onGroupDragEnd?: (dx: number, dy: number) => void
}

const FONT_SIZE = 13
const PADDING_LEFT = 30 // room for the status dot
const PADDING_RIGHT = 16
const HEIGHT = 34
const MIN_WIDTH = 110
const STATUS_DOT_RADIUS = 5
const GO_BUTTON_GAP = 8
const GO_BUTTON_RADIUS = 10

const STATUS_COLORS: Record<SectionActivityStatus, string> = {
  red: '#f14c4c',
  yellow: '#cca700',
  green: '#89d185'
}

const STATUS_CYCLE: SectionActivityStatus[] = ['red', 'yellow', 'green']

// A small pill/chip linking to a Section. Clicking the pill body only
// selects it (so it can be deleted, connected to with a line, etc.) — it no
// longer opens the linked tab. A separate circular "Go" button beside the
// pill does that instead. Renaming is isolated entirely to the sidebar's
// Canvas element list now; there's no on-canvas rename affordance. The pill
// also carries an activity-status dot on its left, cycling red/yellow/green
// on click. Not resizable (auto-width, sized to fit its own label) and not
// a container; sections and their canvas link pills are the same
// underlying concept with two entry points (sidebar list, or a pill placed
// on some other section's canvas).
export function SectionLinkNode({ item, section, onClick, onGroupDragEnd }: Props): JSX.Element {
  const moveItem = useBoardStore((s) => s.moveItem)
  const resizeItem = useBoardStore((s) => s.resizeItem)
  const updateItem = useBoardStore((s) => s.updateItem)
  const { commit } = useSectionHistory()
  // Selection is a SET now (shift-click / marquee), so membership —
  // not equality with the single focused id — decides the highlight.
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)
  const armedTool = useUiStore((s) => s.armedTool)
  const openTab = useUiStore((s) => s.openTab)
  const selected = selectedItemIds.includes(item.id)
  const didDrag = useRef(false)
  const textRef = useRef<Konva.Text>(null)

  const name = section?.name ?? '(deleted section)'

  // Auto-fit width to the label: measure the text with Konva's own text
  // measurement (matches exactly what renders, unlike DOM canvas
  // measureText which can differ by a pixel or two) whenever the name
  // changes, and persist the new pill width if it actually changed. Not a
  // history-worthy commit — it's a derived layout adjustment, not a user
  // action. Deferred one frame so the Text node has actually been laid out
  // with the current font/text before we read its measured width — reading
  // synchronously in the same effect pass can catch it mid-update and
  // measure stale (often zero-width) text.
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

  function cycleStatus(e: KonvaEventObject<MouseEvent>): void {
    e.cancelBubble = true // don't also trigger the pill's own onClick
    const idx = STATUS_CYCLE.indexOf(item.activityStatus)
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]!
    commit(item.sectionId, () => updateItem(item.id, { activityStatus: next }))
  }

  function handleGoButtonClick(e: KonvaEventObject<MouseEvent>): void {
    e.cancelBubble = true // don't also trigger the pill's own onClick
    openTab(item.linkedSectionId)
  }

  return (
    <>
      <BaseObject
        id={item.id}
        x={item.x}
        y={item.y}
        w={item.w}
        h={item.h}
        fill="#2d2d30"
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
          commit(item.sectionId, () => {
            void moveItem(item.id, x, y)
            onGroupDragEnd?.(dx, dy)
          })
        }}
      >
        <Circle
          x={16}
          y={item.h / 2}
          radius={STATUS_DOT_RADIUS}
          fill={STATUS_COLORS[item.activityStatus]}
          onClick={cycleStatus}
          onTap={cycleStatus}
        />
        <Text
          ref={textRef}
          x={PADDING_LEFT}
          y={0}
          width={item.w - PADDING_LEFT - PADDING_RIGHT}
          height={item.h}
          text={name}
          fontSize={FONT_SIZE}
          fill="#cccccc"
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
        <Circle radius={GO_BUTTON_RADIUS} fill="#0e639c" stroke="#1f8ad2" strokeWidth={1} />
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

export { HEIGHT as SECTION_PILL_HEIGHT, MIN_WIDTH as SECTION_PILL_MIN_WIDTH }
