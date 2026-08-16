import { create } from 'zustand'

export interface Section {
  id: string
  name: string
  isHome: boolean
  createdAt: string
  order: number
}

interface BoardState {
  loaded: boolean
  sections: Section[]

  load: () => Promise<void>

  createSection: (name: string) => Promise<Section>
  renameSection: (id: string, name: string) => Promise<void>
  deleteSection: (id: string) => Promise<void>
}

export const useBoardStore = create<BoardState>((set) => ({
  loaded: false,
  sections: [],

  load: async () => {
    const state = await window.lifeboard.data.getFullState()
    set({
      sections: state.sections,
      loaded: true
    })
  },

  createSection: async (name) => {
    const section = await window.lifeboard.sections.create(name)
    set((s) => ({ sections: [...s.sections, section] }))
    return section
  },
  renameSection: async (id, name) => {
    await window.lifeboard.sections.rename(id, name)
    set((s) => ({ sections: s.sections.map((sec) => (sec.id === id ? { ...sec, name } : sec)) }))
  },
  deleteSection: async (id) => {
    await window.lifeboard.sections.delete(id)
    set((s) => ({ sections: s.sections.filter((sec) => sec.id !== id) }))
  }
}))

// Live-patch from main-process-originated changes (e.g. future MCP tool
// calls) by re-fetching full state. Simple and correct; can be made
// incremental later.
let unsubscribeDataChanged: (() => void) | null = null
export function subscribeToDataChanges(): void {
  if (unsubscribeDataChanged) return
  unsubscribeDataChanged = window.lifeboard.events.onDataChanged(() => {
    void useBoardStore.getState().load()
  })
}
