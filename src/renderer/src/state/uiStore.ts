import { create } from 'zustand'

export type PanelKind = 'calendar' | 'notifications' | 'chat' | 'settings' | null

interface UiState {
  sidebarOpen: boolean
  openTabs: string[]
  activeTabId: string | null
  activePanel: PanelKind

  toggleSidebar: () => void
  openTab: (sectionId: string) => void
  closeTab: (sectionId: string) => void
  setActiveTab: (sectionId: string) => void
  togglePanel: (panel: Exclude<PanelKind, null>) => void
  closePanel: () => void
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebarOpen: true,
  openTabs: [],
  activeTabId: null,
  activePanel: null,

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  openTab: (sectionId) => {
    const { openTabs } = get()
    const nextTabs = openTabs.includes(sectionId) ? openTabs : [...openTabs, sectionId]
    set({ openTabs: nextTabs, activeTabId: sectionId })
  },

  closeTab: (sectionId) => {
    const { openTabs, activeTabId } = get()
    const nextTabs = openTabs.filter((id) => id !== sectionId)
    let nextActive = activeTabId
    if (activeTabId === sectionId) {
      nextActive = nextTabs.length > 0 ? (nextTabs[nextTabs.length - 1] ?? null) : null
    }
    set({ openTabs: nextTabs, activeTabId: nextActive ?? null })
  },

  setActiveTab: (sectionId) => set({ activeTabId: sectionId }),

  togglePanel: (panel) =>
    set((s) => ({ activePanel: s.activePanel === panel ? null : panel })),

  closePanel: () => set({ activePanel: null })
}))
