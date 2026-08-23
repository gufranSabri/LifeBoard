import { create } from 'zustand'
import type { Item, Connector } from './boardStore'

// Per-board undo/redo history. Snapshot-based: before each committed
// action, the caller pushes a snapshot of that board's items+connectors
// as they were BEFORE the action; undo restores the most recent snapshot
// and pushes the (now-superseded) current state onto the redo stack, and
// vice versa for redo. Capped at MAX_HISTORY entries per board — a
// commit past the cap drops the oldest undo entry.
//
// "Commit" means a completed user action (drag finished, resize finished,
// text edit committed on blur, create, delete, rename, connector
// created/deleted) — NOT every intermediate frame of a drag or keystroke,
// which would flood a 10-entry cap almost instantly.
export interface BoardSnapshot {
  items: Item[]
  connectors: Connector[]
}

const MAX_HISTORY = 10

interface BoardHistory {
  undoStack: BoardSnapshot[]
  redoStack: BoardSnapshot[]
}

interface HistoryState {
  byBoard: Record<string, BoardHistory | undefined>

  // Call BEFORE applying a committed change, with the board's state as it
  // was just before that change.
  pushUndo: (boardId: string, snapshot: BoardSnapshot) => void
  // Pop the most recent undo snapshot for a board (caller applies it and
  // is responsible for pushing the current pre-undo state onto redo via
  // pushRedo).
  popUndo: (boardId: string) => BoardSnapshot | undefined
  pushRedo: (boardId: string, snapshot: BoardSnapshot) => void
  popRedo: (boardId: string) => BoardSnapshot | undefined
  // Save-as-checkpoint: clears all history for a board.
  clearBoard: (boardId: string) => void
  canUndo: (boardId: string) => boolean
  canRedo: (boardId: string) => boolean
}

function emptyHistory(): BoardHistory {
  return { undoStack: [], redoStack: [] }
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  byBoard: {},

  pushUndo: (boardId, snapshot) =>
    set((s) => {
      const current = s.byBoard[boardId] ?? emptyHistory()
      const nextUndo = [...current.undoStack, snapshot].slice(-MAX_HISTORY)
      // Any new committed action invalidates the redo stack (standard undo/
      // redo semantics: redo only applies to a chain of undos not yet
      // diverged from by a new action).
      return {
        byBoard: { ...s.byBoard, [boardId]: { undoStack: nextUndo, redoStack: [] } }
      }
    }),

  popUndo: (boardId) => {
    const current = get().byBoard[boardId]
    if (!current || current.undoStack.length === 0) return undefined
    const snapshot = current.undoStack[current.undoStack.length - 1]!
    set((s) => ({
      byBoard: {
        ...s.byBoard,
        [boardId]: { ...current, undoStack: current.undoStack.slice(0, -1) }
      }
    }))
    return snapshot
  },

  pushRedo: (boardId, snapshot) =>
    set((s) => {
      const current = s.byBoard[boardId] ?? emptyHistory()
      return {
        byBoard: {
          ...s.byBoard,
          [boardId]: { ...current, redoStack: [...current.redoStack, snapshot].slice(-MAX_HISTORY) }
        }
      }
    }),

  popRedo: (boardId) => {
    const current = get().byBoard[boardId]
    if (!current || current.redoStack.length === 0) return undefined
    const snapshot = current.redoStack[current.redoStack.length - 1]!
    set((s) => ({
      byBoard: {
        ...s.byBoard,
        [boardId]: { ...current, redoStack: current.redoStack.slice(0, -1) }
      }
    }))
    return snapshot
  },

  clearBoard: (boardId) =>
    set((s) => ({ byBoard: { ...s.byBoard, [boardId]: emptyHistory() } })),

  canUndo: (boardId) => (get().byBoard[boardId]?.undoStack.length ?? 0) > 0,
  canRedo: (boardId) => (get().byBoard[boardId]?.redoStack.length ?? 0) > 0
}))
