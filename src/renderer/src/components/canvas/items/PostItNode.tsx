import { Text } from 'react-konva'
import { BaseObject } from '../primitives/BaseObject'
import type { PostItItem } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'

interface Props {
  item: PostItItem
  onClick: (additive: boolean) => void
  /** Moves every OTHER selected item by the same delta (multi-select drag). */
  onGroupDragEnd?: (dx: number, dy: number) => void
}

const COLOR_FILL: Record<PostItItem['color'], string> = {
  yellow: '#f4d35e',
  blue: '#8ecae6',
  pink: '#e8a0bf'
}

const PADDING = 12

// Post-it: plain text (no rich formatting), resizable, no character limit.
// Simple enough to render display text directly in Konva; the editable
// <textarea> only mounts as a sibling overlay while actively editing (see
// PostItOverlay), same click-routing rules as TextItemNode: a single click
// always reaches this node for selection since the overlay is fully
// click-through outside edit mode.
export function PostItNode({ item, onClick, onGroupDragEnd }: Props): JSX.Element {
  const moveItem = useBoardStore((s) => s.moveItem)
  const resizeItem = useBoardStore((s) => s.resizeItem)
  const { commit } = useSectionHistory()
  // Selection is a SET now (shift-click / marquee), so membership —
  // not equality with the single focused id — decides the highlight.
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)
  const editingItemId = useUiStore((s) => s.editingItemId)
  const startEditing = useUiStore((s) => s.startEditing)
  const armedTool = useUiStore((s) => s.armedTool)
  const selected = selectedItemIds.includes(item.id)
  const isEditing = editingItemId === item.id

  return (
    <BaseObject
      id={item.id}
      x={item.x}
      y={item.y}
      w={item.w}
      h={item.h}
      fill={COLOR_FILL[item.color]}
      selected={selected && !isEditing && armedTool?.kind !== 'connector'}
      draggable={!isEditing && armedTool?.kind !== 'connector'}
      minWidth={100}
      minHeight={100}
      onSelect={onClick}
      onDblClick={() => startEditing(item.id)}
      onDragEnd={(x, y, dx, dy) => {
        commit(item.sectionId, () => {
          void moveItem(item.id, x, y)
          onGroupDragEnd?.(dx, dy)
        })
      }}
      onResize={(x, y, w, h) => commit(item.sectionId, () => resizeItem(item.id, x, y, w, h))}
    >
      {!isEditing && (
        <Text
          x={PADDING}
          y={PADDING}
          width={item.w - PADDING * 2}
          height={item.h - PADDING * 2}
          text={item.text || 'Double-click to type…'}
          fontSize={14}
          fill={item.text ? '#2b2410' : 'rgba(43,36,16,0.5)'}
          wrap="word"
          listening={false}
        />
      )}
    </BaseObject>
  )
}
