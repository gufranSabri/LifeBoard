import { useCallback } from 'react'
import { useBoardStore } from '@renderer/state/boardStore'
import { useHistoryStore, type BoardSnapshot } from '@renderer/state/historyStore'

// Wraps committed per-item mutations (move finished, resize finished, text
// edit committed, create, delete, connector created/deleted, rename) so
// each one pushes a pre-change snapshot of the board onto its undo stack
// before applying. Call `commit(boardId, () => boardStoreAction(...))`
// around any single committed action.
export function useBoardHistory(): {
  commit: <T>(boardId: string, apply: () => T) => T
  undo: (boardId: string) => void
  redo: (boardId: string) => void
  saveCheckpoint: (boardId: string) => void
} {
  const pushUndo = useHistoryStore((s) => s.pushUndo)
  const popUndo = useHistoryStore((s) => s.popUndo)
  const pushRedo = useHistoryStore((s) => s.pushRedo)
  const popRedo = useHistoryStore((s) => s.popRedo)
  const clearBoard = useHistoryStore((s) => s.clearBoard)

  const snapshotOf = useCallback((boardId: string): BoardSnapshot => {
    const { items, connectors } = useBoardStore.getState()
    return {
      items: items.filter((i) => i.boardId === boardId),
      connectors: connectors.filter((c) => c.boardId === boardId)
    }
  }, [])

  const commit = useCallback(
    <T,>(boardId: string, apply: () => T): T => {
      pushUndo(boardId, snapshotOf(boardId))
      return apply()
    },
    [pushUndo, snapshotOf]
  )

  const restoreSnapshot = useCallback((boardId: string, snapshot: BoardSnapshot) => {
    useBoardStore.getState().restoreBoardSnapshot(boardId, snapshot)
  }, [])

  const undo = useCallback(
    (boardId: string) => {
      const snapshot = popUndo(boardId)
      if (!snapshot) return
      pushRedo(boardId, snapshotOf(boardId))
      restoreSnapshot(boardId, snapshot)
    },
    [popUndo, pushRedo, snapshotOf, restoreSnapshot]
  )

  const redo = useCallback(
    (boardId: string) => {
      const snapshot = popRedo(boardId)
      if (!snapshot) return
      pushUndo(boardId, snapshotOf(boardId))
      restoreSnapshot(boardId, snapshot)
    },
    [popRedo, pushUndo, snapshotOf, restoreSnapshot]
  )

  const saveCheckpoint = useCallback(
    (boardId: string) => {
      clearBoard(boardId)
    },
    [clearBoard]
  )

  return { commit, undo, redo, saveCheckpoint }
}
