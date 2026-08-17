import { create } from 'zustand'
import type { Item, Connector } from './boardStore'

// Per-section undo/redo history. Snapshot-based: before each committed
// action, the caller pushes a snapshot of that section's items+connectors
// as they were BEFORE the action; undo restores the most recent snapshot
// and pushes the (now-superseded) current state onto the redo stack, and
// vice versa for redo. Capped at MAX_HISTORY entries per section — a
// commit past the cap drops the oldest undo entry.
//
// "Commit" means a completed user action (drag finished, resize finished,
// text edit committed on blur, create, delete, rename, connector
// created/deleted) — NOT every intermediate frame of a drag or keystroke,
// which would flood a 10-entry cap almost instantly.
export interface SectionSnapshot {
  items: Item[]
  connectors: Connector[]
}

const MAX_HISTORY = 10

interface SectionHistory {
  undoStack: SectionSnapshot[]
  redoStack: SectionSnapshot[]
}

interface HistoryState {
  bySection: Record<string, SectionHistory | undefined>

  // Call BEFORE applying a committed change, with the section's state as it
  // was just before that change.
  pushUndo: (sectionId: string, snapshot: SectionSnapshot) => void
  // Pop the most recent undo snapshot for a section (caller applies it and
  // is responsible for pushing the current pre-undo state onto redo via
  // pushRedo).
  popUndo: (sectionId: string) => SectionSnapshot | undefined
  pushRedo: (sectionId: string, snapshot: SectionSnapshot) => void
  popRedo: (sectionId: string) => SectionSnapshot | undefined
  // Save-as-checkpoint: clears all history for a section.
  clearSection: (sectionId: string) => void
  canUndo: (sectionId: string) => boolean
  canRedo: (sectionId: string) => boolean
}

function emptyHistory(): SectionHistory {
  return { undoStack: [], redoStack: [] }
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  bySection: {},

  pushUndo: (sectionId, snapshot) =>
    set((s) => {
      const current = s.bySection[sectionId] ?? emptyHistory()
      const nextUndo = [...current.undoStack, snapshot].slice(-MAX_HISTORY)
      // Any new committed action invalidates the redo stack (standard undo/
      // redo semantics: redo only applies to a chain of undos not yet
      // diverged from by a new action).
      return {
        bySection: { ...s.bySection, [sectionId]: { undoStack: nextUndo, redoStack: [] } }
      }
    }),

  popUndo: (sectionId) => {
    const current = get().bySection[sectionId]
    if (!current || current.undoStack.length === 0) return undefined
    const snapshot = current.undoStack[current.undoStack.length - 1]!
    set((s) => ({
      bySection: {
        ...s.bySection,
        [sectionId]: { ...current, undoStack: current.undoStack.slice(0, -1) }
      }
    }))
    return snapshot
  },

  pushRedo: (sectionId, snapshot) =>
    set((s) => {
      const current = s.bySection[sectionId] ?? emptyHistory()
      return {
        bySection: {
          ...s.bySection,
          [sectionId]: { ...current, redoStack: [...current.redoStack, snapshot].slice(-MAX_HISTORY) }
        }
      }
    }),

  popRedo: (sectionId) => {
    const current = get().bySection[sectionId]
    if (!current || current.redoStack.length === 0) return undefined
    const snapshot = current.redoStack[current.redoStack.length - 1]!
    set((s) => ({
      bySection: {
        ...s.bySection,
        [sectionId]: { ...current, redoStack: current.redoStack.slice(0, -1) }
      }
    }))
    return snapshot
  },

  clearSection: (sectionId) =>
    set((s) => ({ bySection: { ...s.bySection, [sectionId]: emptyHistory() } })),

  canUndo: (sectionId) => (get().bySection[sectionId]?.undoStack.length ?? 0) > 0,
  canRedo: (sectionId) => (get().bySection[sectionId]?.redoStack.length ?? 0) > 0
}))
