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

// 'YYYY-MM-DD' in the LOCAL calendar, matching todoRepeat.ts's todayKey —
// deliberately not `new Date().toISOString()`, which is UTC and would flip
// to the wrong local day for part of the globe.
function todayKey(): string {
  const now = new Date()
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

type CheckpointStatus = 'passed' | 'today' | 'future' | 'overdue'

// Checkpoint dates are plain 'YYYY-MM-DD' strings (see TimelineCheckpointSchema),
// so this is a pure string comparison — no timezone parsing involved.
//
// A passed checkpoint is normally gray, EXCEPT when it has a linked to-do
// that's still not done — that overrides gray with 'overdue' (red), since
// the date came and went without the linked work being finished. A passed
// checkpoint with no link, or whose link is done, stays plain gray.
function statusFor(date: string, linkedTodo: TodoRef | null): CheckpointStatus {
  const today = todayKey()
  if (date < today) return linkedTodo && !linkedTodo.done ? 'overdue' : 'passed'
  if (date === today) return 'today'
  return 'future'
}

const STATUS_CLASS: Record<CheckpointStatus, string> = {
  passed: 'nodeStatusPassed',
  today: 'nodeStatusToday',
  future: 'nodeStatusFuture',
  overdue: 'nodeStatusOverdue'
}

// One pill on the tree: name, date, and (if linked) the resolved to-do's
// name + done state, read-only — clicking the link jumps to that board and
// focuses the item, same mechanism CalendarView uses for its deadlines.
// Start (parentId === null) is fixed by the store — always today, never
// linked, never deletable — so it gets neither edit nor delete affordances.
// Delete is further limited to leaf checkpoints, matching deleteCheckpoint's
// guard: deleting a branch point would orphan its subtree.
//
// Colored by date relative to today — gray (passed), yellow (today), green
// (future), or red (passed with an unfinished linked to-do) — via a left
// accent bar, so the pill stays legible rather than recoloring its whole
// background.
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
  const status = statusFor(checkpoint.date, linkedTodo)

  function jumpToLinkedTodo(): void {
    if (!linkedTodo) return
    openTab(linkedTodo.boardId)
    requestFocusItem(linkedTodo.itemId)
  }

  return (
    <div className={`${styles.node} ${styles[STATUS_CLASS[status]]}`}>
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
