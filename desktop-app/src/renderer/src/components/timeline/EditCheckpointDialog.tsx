import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import type { TimelineCheckpoint } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { selectTodoRefs } from '@renderer/state/timelineSelectors'
import styles from './TimelineRow.module.css'

interface EditCheckpointDialogProps {
  checkpoint: TimelineCheckpoint
  /** Every checkpoint in the same timeline — needed to build the "move
   * under" parent picker and to exclude invalid targets (itself and its own
   * descendants), mirroring the store's own cycle guard. */
  siblingCheckpoints: TimelineCheckpoint[]
  onClose: () => void
}

const NO_LINK = ''

// Collects every checkpoint id reachable by walking DOWN from `rootId`
// (i.e. its full subtree) — these are exactly the ids that can't legally
// become `rootId`'s new parent, since doing so would create a cycle.
function descendantIds(checkpoints: TimelineCheckpoint[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, TimelineCheckpoint[]>()
  for (const c of checkpoints) {
    if (c.parentId === null) continue
    const list = childrenByParent.get(c.parentId) ?? []
    list.push(c)
    childrenByParent.set(c.parentId, list)
  }
  const out = new Set<string>()
  const stack = [...(childrenByParent.get(rootId) ?? [])]
  while (stack.length > 0) {
    const node = stack.pop()!
    out.add(node.id)
    stack.push(...(childrenByParent.get(node.id) ?? []))
  }
  return out
}

// Same fields as AddCheckpointDialog, pre-filled from the checkpoint being
// edited and writing through updateCheckpoint instead of createCheckpoint.
// Never rendered for the Start checkpoint — CheckpointNode omits the edit
// affordance there since Start's date/link/parent are fixed invariants
// enforced by the store (see updateCheckpoint's isStart branch).
export function EditCheckpointDialog({
  checkpoint,
  siblingCheckpoints,
  onClose
}: EditCheckpointDialogProps): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const updateCheckpoint = useBoardStore((s) => s.updateCheckpoint)

  const [name, setName] = useState(checkpoint.name)
  const [date, setDate] = useState(() => format(parseISO(checkpoint.date), 'yyyy-MM-dd'))
  const [linkKey, setLinkKey] = useState(
    checkpoint.linkedTodo ? `${checkpoint.linkedTodo.itemId}::${checkpoint.linkedTodo.nodeId}` : NO_LINK
  )
  const [parentId, setParentId] = useState(checkpoint.parentId ?? '')
  const [submitting, setSubmitting] = useState(false)

  const todoRefs = useMemo(() => selectTodoRefs(items, boards), [items, boards])

  // A checkpoint can't become its own parent, and can't move under one of
  // its own descendants (that would create a cycle) — the store enforces
  // this too, but excluding those options here means the picker never even
  // offers an invalid move.
  const invalidParentIds = useMemo(
    () => new Set([checkpoint.id, ...descendantIds(siblingCheckpoints, checkpoint.id)]),
    [siblingCheckpoints, checkpoint.id]
  )
  const parentOptions = siblingCheckpoints.filter((c) => !invalidParentIds.has(c.id))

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
        linkedTodo: itemId && nodeId ? { itemId, nodeId } : null,
        parentId: parentId || undefined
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
          Parent checkpoint
          <select
            className={styles.dialogInput}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            {parentOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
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
