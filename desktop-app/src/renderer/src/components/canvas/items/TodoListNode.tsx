import { BaseObject } from '../primitives/BaseObject'
import type { TodoListItem } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { MIN_TODO_HEIGHT, MIN_TODO_WIDTH } from './todoTree'

interface Props {
  item: TodoListItem
  onClick: (additive: boolean) => void
}

// Pure-Konva half of a To-do list item: a BaseObject (drag/select/border)
// only — no resize handle (the card auto-grows its height to fit rows, per
// design). All the interactive tree UI (checkboxes, text, deadlines,
// add/indent buttons) lives in TodoListOverlay as a sibling HTML element —
// same reasoning as TextItemOverlay: portaling DOM into the Konva tree
// crashes react-konva's reconciler.
export function TodoListNode({ item, onClick }: Props): JSX.Element {
  // Selection is a SET now (shift-click / marquee), so membership —
  // not equality with the single focused id — decides the highlight.
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)
  const armedTool = useUiStore((s) => s.armedTool)
  const selected = selectedItemIds.includes(item.id)

  return (
    <BaseObject
      id={item.id}
      x={item.x}
      y={item.y}
      w={item.w}
      h={item.h}
      fill="#252526"
      selected={selected && armedTool?.kind !== 'connector'}
      // Not Konva-draggable: this card is moved by the red bar in its DOM
      // overlay instead. Leaving Konva drag enabled too would mean the card
      // could be dragged from the narrow gaps between its own controls,
      // which is exactly the ambiguous grab area the bar exists to replace.
      draggable={false}
      resizable={false}
      minWidth={MIN_TODO_WIDTH}
      minHeight={MIN_TODO_HEIGHT}
      onSelect={onClick}
    />
  )
}
