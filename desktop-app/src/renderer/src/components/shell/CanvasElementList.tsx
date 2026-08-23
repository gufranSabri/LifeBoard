import { useEffect, useRef, useState } from 'react'
import {
  StickyNote,
  Type,
  FolderKanban,
  GitBranch,
  ListChecks,
  Pencil,
  Check,
  X,
  ChevronRight,
  ChevronDown,
  GripVertical
} from 'lucide-react'
import { useBoardStore, type Item } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { buildElementRows } from './elementTree'
import { reparentPatches } from './elementTree'
import {
  droppableRows,
  resolveElementDrop,
  pointerToElementDepth,
  ELEMENT_INDENT_PX,
  type ElementDropTarget
} from './elementDrag'
import styles from './CanvasElementList.module.css'

interface Props {
  boardId: string
}

const TYPE_ICON: Record<Item['type'], typeof StickyNote> = {
  postit: StickyNote,
  text: Type,
  todo: ListChecks,
  board: FolderKanban,
  timeline: GitBranch
}

const TYPE_LABEL: Record<Item['type'], string> = {
  postit: 'Post-it',
  text: 'Text',
  todo: 'To-do List',
  board: 'Board',
  timeline: 'Timeline'
}

// Lists every item on the CURRENTLY ACTIVE canvas tab's board — clicking
// an entry pans the canvas to center on that item and selects it. Every
// type can be renamed inline here, including board and timeline pills:
// neither has a `name` of its own (its label IS the linked Board's/
// Timeline's name), so those cases route to renameBoard/renameTimeline
// instead of updateItem — see commitEditing.
//
// Rows can also be dragged to reorder and to nest under one another, the
// same gesture the to-do list uses. That nesting is purely an outline for
// this list: it never moves or re-parents anything on the canvas.
export function CanvasElementList({ boardId }: Props): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const timelines = useBoardStore((s) => s.timelines)
  const updateItem = useBoardStore((s) => s.updateItem)
  const updateItems = useBoardStore((s) => s.updateItems)
  const renameBoard = useBoardStore((s) => s.renameBoard)
  const renameTimeline = useBoardStore((s) => s.renameTimeline)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)
  const selectItem = useUiStore((s) => s.selectItem)
  const selectedItemIds = useUiStore((s) => s.selectedItemIds)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(() => new Set())
  const collapseAllSignal = useUiStore((s) => s.collapseAllSignal)

  // "Collapse all" from the sidebar's Canvas header. Collapses every row that
  // actually has children — collapsing leaves would be meaningless and would
  // also make the set grow without bound as items come and go.
  useEffect(() => {
    if (collapseAllSignal === 0) return // initial mount, not a real request
    setCollapsedIds(
      new Set(items.filter((i) => items.some((c) => c.parentId === i.id)).map((i) => i.id))
    )
    // Deliberately keyed on the signal ALONE. Adding `items` would re-run this
    // (and re-collapse everything the user just expanded) on any item edit —
    // the signal is the whole trigger; `items` is only read to build the set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseAllSignal])
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ gapIndex: number; target: ElementDropTarget } | null>(null)
  const dropRef = useRef<{ gapIndex: number; target: ElementDropTarget } | null>(null)
  dropRef.current = drop
  const listRef = useRef<HTMLDivElement>(null)

  const boardItems = items.filter((i) => i.boardId === boardId)
  const rows = buildElementRows(boardItems, collapsedIds)

  function displayName(item: Item): string {
    if (item.type === 'board') {
      return boards.find((s) => s.id === item.linkedBoardId)?.name ?? '(deleted board)'
    }
    if (item.type === 'timeline') {
      return timelines.find((t) => t.id === item.linkedTimelineId)?.name ?? '(deleted timeline)'
    }
    return item.name
  }

  function startEditing(item: Item): void {
    setEditingId(item.id)
    setEditingName(displayName(item))
  }

  async function commitEditing(): Promise<void> {
    const trimmed = editingName.trim()
    if (editingId && trimmed) {
      const item = items.find((i) => i.id === editingId)
      // A board pill has no `name` of its own — its label IS the linked
      // Board's name, so renaming it has to update the Board record. Writing
      // `name` onto the item instead would silently do nothing visible.
      if (item?.type === 'board') {
        await renameBoard(item.linkedBoardId, trimmed)
      } else if (item?.type === 'timeline') {
        await renameTimeline(item.linkedTimelineId, trimmed)
      } else {
        await updateItem(editingId, { name: trimmed })
      }
    }
    setEditingId(null)
  }

  function toggleCollapsed(id: string): void {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleDragStart(id: string, e: React.PointerEvent): void {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    setDraggingId(id)
  }

  useEffect(() => {
    if (!draggingId) return

    function handleMove(e: PointerEvent): void {
      const listEl = listRef.current
      if (!listEl || !draggingId) return

      const listBox = listEl.getBoundingClientRect()
      const localX = e.clientX - listBox.left
      const slots = Array.from(listEl.querySelectorAll<HTMLElement>('[data-row-index]'))

      // Nearest gap by row midpoint, in rendered-row space.
      let renderGap = 0
      for (const slot of slots) {
        const box = slot.getBoundingClientRect()
        if (e.clientY < box.top + box.height / 2) break
        renderGap++
      }

      // The tree math runs against the rows an item may actually land
      // between (itself and its descendants excluded), so translate the gap
      // into that list's index space.
      const candidates = droppableRows(rows, boardItems, draggingId)
      const excludedBefore = rows
        .slice(0, renderGap)
        .filter((r) => !candidates.some((c) => c.item.id === r.item.id)).length
      const dropGap = renderGap - excludedBefore

      const target = resolveElementDrop(
        candidates,
        boardItems,
        draggingId,
        dropGap,
        pointerToElementDepth(localX)
      )
      setDrop(target ? { gapIndex: renderGap, target } : null)
    }

    function handleUp(): void {
      const pending = dropRef.current
      if (draggingId && pending) {
        const patches = reparentPatches(
          boardItems,
          draggingId,
          pending.target.parentId,
          pending.target.index
        )
        if (patches.length > 0) {
          void updateItems(
            patches.map((p) => ({
              id: p.id,
              patch: { parentId: p.parentId, listOrder: p.listOrder }
            }))
          )
        }
      }
      setDraggingId(null)
      setDrop(null)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingId, items, boardId, collapsedIds])

  if (boardItems.length === 0) {
    return <div className={styles.empty}>Nothing on this canvas yet</div>
  }

  return (
    <div ref={listRef} className={styles.list}>
      {rows.map((row, i) => {
        const item = row.item
        const Icon = TYPE_ICON[item.type]
        const isEditing = editingId === item.id
        const isSelected = selectedItemIds.includes(item.id)

        return (
          <div key={item.id} data-row-index={i}>
            {drop && drop.gapIndex === i && (
              <div
                className={styles.dropIndicator}
                style={{ marginLeft: drop.target.depth * ELEMENT_INDENT_PX }}
              />
            )}
            <div
              className={`${styles.row} ${isSelected ? styles.rowSelected : ''} ${
                draggingId === item.id ? styles.rowDragging : ''
              }`}
              style={{ paddingLeft: row.depth * ELEMENT_INDENT_PX }}
            >
              {isEditing ? (
                <div className={styles.editRow}>
                  <input
                    className={styles.renameInput}
                    autoFocus
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitEditing()
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                  />
                  <button className={styles.smallIconButton} onClick={() => void commitEditing()}>
                    <Check size={12} />
                  </button>
                  <button className={styles.smallIconButton} onClick={() => setEditingId(null)}>
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    className={styles.dragHandle}
                    onPointerDown={(e) => handleDragStart(item.id, e)}
                    aria-label="Reorder"
                    title="Drag to reorder or group"
                  >
                    <GripVertical size={18} strokeWidth={2.5} />
                  </button>
                  <button
                    className={styles.collapseButton}
                    onClick={() => toggleCollapsed(item.id)}
                    style={{ visibility: row.hasChildren ? 'visible' : 'hidden' }}
                    aria-label={collapsedIds.has(item.id) ? 'Expand' : 'Collapse'}
                  >
                    {collapsedIds.has(item.id) ? (
                      <ChevronRight size={13} />
                    ) : (
                      <ChevronDown size={13} />
                    )}
                  </button>
                  <button
                    className={styles.itemButton}
                    onClick={() => {
                      selectItem(item.id)
                      requestFocusItem(item.id)
                    }}
                    title={`${TYPE_LABEL[item.type]}: ${displayName(item)}`}
                  >
                    <Icon size={13} className={styles.itemIcon} />
                    <span className={styles.itemName}>{displayName(item)}</span>
                  </button>
                  {/* Every type is renameable, boards included — for a board
                      pill the edit is routed to the Board record. */}
                  <button
                    className={styles.smallIconButton}
                    onClick={() => startEditing(item)}
                    aria-label="Rename"
                    title="Rename"
                  >
                    <Pencil size={11} />
                  </button>
                </>
              )}
            </div>
          </div>
        )
      })}
      {drop && drop.gapIndex === rows.length && (
        <div
          className={styles.dropIndicator}
          style={{ marginLeft: drop.target.depth * ELEMENT_INDENT_PX }}
        />
      )}
    </div>
  )
}
