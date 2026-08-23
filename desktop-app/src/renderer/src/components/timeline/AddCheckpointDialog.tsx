import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { format } from 'date-fns'
import { useBoardStore } from '@renderer/state/boardStore'
import { selectTodoRefs, type TodoRef } from '@renderer/state/timelineSelectors'
import { TodoLinkPicker } from './TodoLinkPicker'
import styles from './TimelineRow.module.css'

interface AddCheckpointDialogProps {
  timelineId: string
  parentId: string
  parentName: string
  onClose: () => void
}

// Inline form for adding a checkpoint after a given parent — name, date
// (defaults today), and an optional read-only link to any to-do node across
// every board.
export function AddCheckpointDialog({
  timelineId,
  parentId,
  parentName,
  onClose
}: AddCheckpointDialogProps): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const createCheckpoint = useBoardStore((s) => s.createCheckpoint)

  const [name, setName] = useState('')
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const [linkedTodo, setLinkedTodo] = useState<TodoRef | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const todoRefs = useMemo(() => selectTodoRefs(items, boards), [items, boards])

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    try {
      await createCheckpoint({
        timelineId,
        name: trimmed,
        date,
        parentId,
        linkedTodo: linkedTodo ? { itemId: linkedTodo.itemId, nodeId: linkedTodo.nodeId } : null
      })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className={styles.dialogBackdrop} onClick={onClose}>
      <form className={styles.dialog} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className={styles.dialogHeader}>
          <span>Add checkpoint after &quot;{parentName}&quot;</span>
          <button type="button" className={styles.smallIconButton} onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <label className={styles.dialogLabel}>
          Name
          <input
            className={styles.dialogInput}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Checkpoint name"
          />
        </label>

        <label className={styles.dialogLabel}>
          Date
          <input
            className={styles.dialogInput}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>

        <label className={styles.dialogLabel}>
          Linked to-do (optional)
          <TodoLinkPicker todoRefs={todoRefs} value={linkedTodo} onChange={setLinkedTodo} />
        </label>

        <div className={styles.dialogActions}>
          <button type="button" className={styles.dialogCancel} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.dialogSubmit} disabled={!name.trim() || submitting}>
            Add
          </button>
        </div>
      </form>
    </div>
  )
}
