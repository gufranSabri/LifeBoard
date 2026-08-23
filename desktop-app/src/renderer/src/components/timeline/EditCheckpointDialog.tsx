import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import type { TimelineCheckpoint } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { selectTodoRefs } from '@renderer/state/timelineSelectors'
import styles from './TimelineRow.module.css'

interface EditCheckpointDialogProps {
  checkpoint: TimelineCheckpoint
  onClose: () => void
}

const NO_LINK = ''

// Same fields as AddCheckpointDialog, pre-filled from the checkpoint being
// edited and writing through updateCheckpoint instead of createCheckpoint.
// Never rendered for the Start checkpoint — CheckpointNode omits the edit
// affordance there since Start's date/link are fixed invariants enforced
// by the store (see updateCheckpoint's isStart branch).
export function EditCheckpointDialog({ checkpoint, onClose }: EditCheckpointDialogProps): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const updateCheckpoint = useBoardStore((s) => s.updateCheckpoint)

  const [name, setName] = useState(checkpoint.name)
  const [date, setDate] = useState(() => format(parseISO(checkpoint.date), 'yyyy-MM-dd'))
  const [linkKey, setLinkKey] = useState(
    checkpoint.linkedTodo ? `${checkpoint.linkedTodo.itemId}::${checkpoint.linkedTodo.nodeId}` : NO_LINK
  )
  const [submitting, setSubmitting] = useState(false)

  const todoRefs = useMemo(() => selectTodoRefs(items, boards), [items, boards])

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    const [itemId, nodeId] = linkKey ? linkKey.split('::') : [undefined, undefined]
    try {
      await updateCheckpoint(checkpoint.id, {
        name: trimmed,
        date,
        linkedTodo: itemId && nodeId ? { itemId, nodeId } : null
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
          <span>Edit checkpoint</span>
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
          <select
            className={styles.dialogInput}
            value={linkKey}
            onChange={(e) => setLinkKey(e.target.value)}
          >
            <option value={NO_LINK}>No link</option>
            {todoRefs.map((ref) => (
              <option key={`${ref.itemId}::${ref.nodeId}`} value={`${ref.itemId}::${ref.nodeId}`}>
                {ref.boardName} · {ref.itemName} · {ref.nodeText || '(untitled)'}
              </option>
            ))}
          </select>
        </label>

        <div className={styles.dialogActions}>
          <button type="button" className={styles.dialogCancel} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.dialogSubmit} disabled={!name.trim() || submitting}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
