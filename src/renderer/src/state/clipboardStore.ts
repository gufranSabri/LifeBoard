import { create } from 'zustand'
import type { Item } from './boardStore'

// In-app clipboard for canvas items.
//
// Deliberately app-local rather than the system clipboard: these are
// structured board records (nested to-do trees, tiptap documents), not text,
// and round-tripping them through the OS clipboard would mean inventing a
// serialization format for no gain. The tradeoff is that copy/paste doesn't
// cross into other applications, which isn't something a board item has a
// meaningful representation for anyway.
//
// Connectors are intentionally NOT copied (per product decision): a
// connector is a relationship between two specific items, and pasting one
// would either dangle or silently re-point at a copy, both worse than
// simply not carrying it over.

export interface ClipboardEntry {
  // Full item records, minus the identity/bookkeeping fields that must be
  // regenerated on paste (id, sectionId, timestamps).
  items: Item[]
  // Where the copy came from, used to offset a same-section paste so the
  // duplicate doesn't land exactly on top of the original.
  sourceSectionId: string
  // Cut removes the originals, so a same-section paste has nothing to
  // overlap and should land exactly where the items were — offsetting it
  // would make a cut/paste round-trip drift across the canvas.
  wasCut: boolean
}

interface ClipboardState {
  entry: ClipboardEntry | null
  // Number of times the current entry has been pasted, so repeated pastes
  // cascade instead of stacking on one spot.
  pasteCount: number

  copy: (items: Item[], sourceSectionId: string, wasCut?: boolean) => void
  /** Bumps and returns the paste index for cascade offsetting. */
  nextPasteIndex: () => number
  clear: () => void
}

export const useClipboardStore = create<ClipboardState>((set, get) => ({
  entry: null,
  pasteCount: 0,

  copy: (items, sourceSectionId, wasCut = false) =>
    set({
      // Deep-cloned at copy time so later edits to the originals (or the
      // deletion a cut performs immediately after) can't mutate what's on
      // the clipboard.
      entry: { items: structuredClone(items), sourceSectionId, wasCut },
      pasteCount: 0
    }),

  nextPasteIndex: () => {
    const next = get().pasteCount + 1
    set({ pasteCount: next })
    return next
  },

  clear: () => set({ entry: null, pasteCount: 0 })
}))
