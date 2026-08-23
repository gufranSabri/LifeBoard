import { Link2, Plus } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import type { TimelineCheckpoint } from '@renderer/state/boardStore'
import type { TodoRef } from '@renderer/state/timelineSelectors'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './TimelineRow.module.css'

interface CheckpointNodeProps {
  checkpoint: TimelineCheckpoint
  linkedTodo: TodoRef | null
  onAddChild: () => void
}

// One pill on the tree: name, date, and (if linked) the resolved to-do's
// name + done state, read-only — clicking the link jumps to that board and
// focuses the item, same mechanism CalendarView uses for its deadlines.
export function CheckpointNode({ checkpoint, linkedTodo, onAddChild }: CheckpointNodeProps): JSX.Element {
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)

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
      <button className={styles.addChildButton} onClick={onAddChild} title="Add checkpoint after this">
        <Plus size={11} />
      </button>
    </div>
  )
}
