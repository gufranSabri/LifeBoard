import { useCallback } from 'react'
import { useBoardStore } from '@renderer/state/boardStore'
import { useHistoryStore, type SectionSnapshot } from '@renderer/state/historyStore'

// Wraps committed per-item mutations (move finished, resize finished, text
// edit committed, create, delete, connector created/deleted, rename) so
// each one pushes a pre-change snapshot of the section onto its undo stack
// before applying. Call `commit(sectionId, () => boardStoreAction(...))`
// around any single committed action.
export function useSectionHistory(): {
  commit: <T>(sectionId: string, apply: () => T) => T
  undo: (sectionId: string) => void
  redo: (sectionId: string) => void
  saveCheckpoint: (sectionId: string) => void
} {
  const pushUndo = useHistoryStore((s) => s.pushUndo)
  const popUndo = useHistoryStore((s) => s.popUndo)
  const pushRedo = useHistoryStore((s) => s.pushRedo)
  const popRedo = useHistoryStore((s) => s.popRedo)
  const clearSection = useHistoryStore((s) => s.clearSection)

  const snapshotOf = useCallback((sectionId: string): SectionSnapshot => {
    const { items, connectors } = useBoardStore.getState()
    return {
      items: items.filter((i) => i.sectionId === sectionId),
      connectors: connectors.filter((c) => c.sectionId === sectionId)
    }
  }, [])

  const commit = useCallback(
    <T,>(sectionId: string, apply: () => T): T => {
      pushUndo(sectionId, snapshotOf(sectionId))
      return apply()
    },
    [pushUndo, snapshotOf]
  )

  const restoreSnapshot = useCallback((sectionId: string, snapshot: SectionSnapshot) => {
    useBoardStore.getState().restoreSectionSnapshot(sectionId, snapshot)
  }, [])

  const undo = useCallback(
    (sectionId: string) => {
      const snapshot = popUndo(sectionId)
      if (!snapshot) return
      pushRedo(sectionId, snapshotOf(sectionId))
      restoreSnapshot(sectionId, snapshot)
    },
    [popUndo, pushRedo, snapshotOf, restoreSnapshot]
  )

  const redo = useCallback(
    (sectionId: string) => {
      const snapshot = popRedo(sectionId)
      if (!snapshot) return
      pushUndo(sectionId, snapshotOf(sectionId))
      restoreSnapshot(sectionId, snapshot)
    },
    [popRedo, pushUndo, snapshotOf, restoreSnapshot]
  )

  const saveCheckpoint = useCallback(
    (sectionId: string) => {
      clearSection(sectionId)
    },
    [clearSection]
  )

  return { commit, undo, redo, saveCheckpoint }
}
