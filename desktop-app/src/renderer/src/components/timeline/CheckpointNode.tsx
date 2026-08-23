import { Link2, Pencil, Plus, Trash2 } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import type { TimelineCheckpoint } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import type { TodoRef } from '@renderer/state/timelineSelectors'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './TimelineRow.module.css'

interface CheckpointNodeProps {
  checkpoint: TimelineCheckpoint
  linkedTodo: TodoRef | null
  hasChildren: boolean
  onAddChild: () => void
  onEdit: () => void
}

// One pill on the tree: name, date, and (if linked) the resolved to-do's
// name + done state, read-only — clicking the link jumps to that board and
// focuses the item, same mechanism CalendarView uses for its deadlines.
// Start (parentId === null) is fixed by the store — always today, never
// linked, never deletable — so it gets neither edit nor delete affordances.
// Delete is further limited to leaf checkpoints, matching deleteCheckpoint's
// guard: deleting a branch point would orphan its subtree.
export function CheckpointNode({
  checkpoint,
  linkedTodo,
  hasChildren,
  onAddChild,
  onEdit
}: CheckpointNodeProps): JSX.Element {
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)
  const deleteCheckpoint = useBoardStore((s) => s.deleteCheckpoint)
  const isStart = checkpoint.parentId === null

  function jumpToLinkedTodo(): void {
    if (!linkedTodo) return
    openTab(linkedTodo.boardId)
    requestFocusItem(linkedTodo.itemId)
  }

  return (
    <div className={styles.node}>
      <div className={styles.nodeName}>{checkpoint.name}</div>
      <div className={styles.nodeDate}>{format(parseISO(checkpoint.date), 'MMM d, yyyy')}</div>
      {linkedTodo && (
        <button
          className={`${styles.nodeLink} ${linkedTodo.done ? styles.nodeLinkDone : ''}`}
          onClick={jumpToLinkedTodo}
          title={`${linkedTodo.boardName} · ${linkedTodo.itemName}`}
        >
          <Link2 size={10} />
          <span>{linkedTodo.nodeText || '(untitled)'}</span>
        </button>
      )}
      {!isStart && (
        <button className={styles.nodeIconButton} onClick={onEdit} title="Edit checkpoint">
          <Pencil size={11} />
        </button>
      )}
      {!isStart && !hasChildren && (
        <button
          className={styles.nodeIconButton}
          onClick={() => void deleteCheckpoint(checkpoint.id)}
          title="Delete checkpoint"
        >
          <Trash2 size={11} />
        </button>
      )}
      <button className={styles.addChildButton} onClick={onAddChild} title="Add checkpoint after this">
        <Plus size={11} />
      </button>
    </div>
  )
}
