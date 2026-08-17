import { Line, Rect } from 'react-konva'
import { BaseObject } from '../primitives/BaseObject'
import { useThemeColor } from '@renderer/hooks/useThemeColor'
import type { TextItem } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'

interface Props {
  item: TextItem
  onClick: (additive: boolean) => void
  /** Moves every OTHER selected item by the same delta (multi-select drag). */
  onGroupDragEnd?: (dx: number, dy: number) => void
}

// Pure-Konva half of a Text item: a BaseObject (drag/resize/select/border)
// plus a faint underline so an empty text box is still visible/locatable.
// The actual Tiptap rich-text editor is rendered by TextItemOverlay as a
// sibling HTML element — see that file for why it can't live in this tree.
//
// Click behavior: single click selects (shows resize handles, blocks the
// overlay editor from intercepting clicks). Double-click enters edit mode
// (TextItemOverlay's editor becomes interactive and grabs focus). While
// editing, this node stops being draggable/showing a Transformer so it
// doesn't fight with the text cursor.
//
// `onClick` is provided by the parent (CanvasView) rather than this
// component calling `selectItem` directly, because a click on an item means
// different things depending on canvas mode: normal select, or "this is the
// source/target of a connector I'm drawing."
export function TextItemNode({ item, onClick, onGroupDragEnd }: Props): JSX.Element {
  const moveItem = useBoardStore((s) => s.moveItem)
  const resizeItem = useBoardStore((s) => s.resizeItem)
  const { commit } = useSectionHistory()
  // Selection is a SET now (shift-click / marquee), so membership —
  // not equality with the single focused id — decides the highlight.
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)
  const editingItemId = useUiStore((s) => s.editingItemId)
  const startEditing = useUiStore((s) => s.startEditing)
  const armedTool = useUiStore((s) => s.armedTool)
  const connectorSourceId = useUiStore((s) => s.connectorSourceId)
  const selected = selectedItemIds.includes(item.id)
  const isEditing = editingItemId === item.id
  const isConnectorSource = armedTool?.kind === 'connector' && connectorSourceId === item.id
  const underlineColor = useThemeColor('--lb-text-underline')

  return (
    <BaseObject
      id={item.id}
      x={item.x}
      y={item.y}
      w={item.w}
      h={item.h}
      // Only show Transformer/resize handles for a real selection, not
      // while editing text or while this item is the pending source of a
      // connector being drawn.
      selected={selected && !isEditing && armedTool?.kind !== 'connector'}
      draggable={!isEditing && armedTool?.kind !== 'connector'}
      minWidth={100}
      minHeight={40}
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
      <Line points={[0, item.h - 1, item.w, item.h - 1]} stroke={underlineColor} strokeWidth={1} />
      {isConnectorSource && (
        <Rect
          width={item.w}
          height={item.h}
          stroke="#89d185"
          strokeWidth={2}
          dash={[6, 4]}
          cornerRadius={6}
          listening={false}
        />
      )}
    </BaseObject>
  )
}
