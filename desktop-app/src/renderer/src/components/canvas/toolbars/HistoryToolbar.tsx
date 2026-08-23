import { Undo2, Redo2 } from 'lucide-react'
import { useHistoryStore } from '@renderer/state/historyStore'
import { useBoardHistory } from '@renderer/hooks/useBoardHistory'
import styles from './Toolbar.module.css'

interface Props {
  boardId: string
}

export function HistoryToolbar({ boardId }: Props): JSX.Element {
  const { undo, redo } = useBoardHistory()
  // Subscribe directly so the buttons re-render as the stacks change —
  // canUndo/canRedo are plain reads, not reactive on their own.
  const canUndo = useHistoryStore((s) => (s.byBoard[boardId]?.undoStack.length ?? 0) > 0)
  const canRedo = useHistoryStore((s) => (s.byBoard[boardId]?.redoStack.length ?? 0) > 0)

  return (
    <div className={`${styles.toolbar} ${styles.toolbarHorizontal}`}>
      <button
        className={styles.toolButton}
        disabled={!canUndo}
        onClick={() => undo(boardId)}
        title="Undo"
        aria-label="Undo"
      >
        <Undo2 size={15} />
      </button>
      <button
        className={styles.toolButton}
        disabled={!canRedo}
        onClick={() => redo(boardId)}
        title="Redo"
        aria-label="Redo"
      >
        <Redo2 size={15} />
      </button>
      {/* No Save button or status badge: every change is already written to
          disk as it happens (renderer → IPC → atomic write in the main
          process), so a persistent "Saved" indicator is just noise. */}
    </div>
  )
}
