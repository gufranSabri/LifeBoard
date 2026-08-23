import { create } from 'zustand'

export type PanelKind = 'notifications' | 'chat' | 'settings' | null

// A pseudo-tab id for the Calendar — lives in the same openTabs/TabBar
// system as board tabs (open/close/switch identically) but isn't backed
// by a Board record, so it's exempted from pruneTabs' board-existence
// check and MainBody renders it specially (CalendarView, not CanvasView).
export const CALENDAR_TAB_ID = '__calendar__'

// Same pseudo-tab arrangement as the Calendar: not backed by a Board, so
// it's exempt from pruneTabs and rendered specially by MainBody.
export const DASHBOARD_TAB_ID = '__dashboard__'

// Same pseudo-tab arrangement as the Calendar/Dashboard: TimelineBoard's
// data (timelines) isn't backed by a Board record either.
export const TIMELINE_TAB_ID = '__timeline__'

// Pseudo-tabs are the tabs with no Board record behind them.
export const PSEUDO_TAB_IDS: readonly string[] = [CALENDAR_TAB_ID, DASHBOARD_TAB_ID, TIMELINE_TAB_ID]

// What clicking the canvas currently does:
//  - null: nothing armed, canvas clicks just deselect
//  - { kind: 'item', itemType }: next canvas click creates that item type
//  - { kind: 'connector', style }: connector draw mode — click a source
//    item, then a target item, to create a connector of that style
export type ArmedTool =
  | { kind: 'item'; itemType: 'text' | 'postit' | 'todo' | 'board' | 'timeline' }
  | { kind: 'connector'; style: 'straight' | 'elbow' | 'curved' }
  | null

interface UiState {
  sidebarOpen: boolean
  openTabs: string[]
  activeTabId: string | null
  activePanel: PanelKind
  armedTool: ArmedTool
  // The primary/last-clicked item. Kept as its own field (rather than
  // derived from selectedItemIds) because single-item UI — overlays,
  // toolbars, edit mode — keys off "the one item in focus", which is not
  // the same question as "what's in the selection".
  selectedItemId: string | null
  // Every selected item, including selectedItemId. A single click yields a
  // one-element set; shift-click and marquee produce larger ones.
  selectedItemIds: string[]
  selectedConnectorId: string | null
  // Live marquee rect in CANVAS space while a drag-select is in progress,
  // or null when not marquee-selecting. CanvasView renders it and computes
  // the intersection on release.
  marquee: { x: number; y: number; w: number; h: number } | null
  // First item clicked while a connector tool is armed, awaiting a second
  // (target) click to complete the connection.
  connectorSourceId: string | null
  // The item currently in text-edit mode (double-clicked). Distinct from
  // selectedItemId: an item can be selected (shows resize handles, blocks
  // clicks from reaching its editor) without being in edit mode.
  editingItemId: string | null
  // Set by "jump to this element" (sidebar Canvas list clicks) — the active
  // CanvasView watches this and pans/selects accordingly. `token` is bumped
  // on every request so clicking the SAME item twice in a row still
  // re-triggers the effect (a plain itemId wouldn't change).
  focusRequest: { itemId: string; token: number } | null
  // Same idea as focusRequest, but for jumping to a specific Timeline within
  // TimelineBoardView — all timelines share one pseudo-tab (TIMELINE_TAB_ID),
  // so opening that tab alone doesn't say which timeline to scroll to.
  timelineFocusRequest: { timelineId: string; token: number } | null

  toggleSidebar: () => void
  openTab: (boardId: string) => void
  closeTab: (boardId: string) => void
  setActiveTab: (boardId: string) => void
  /** Drops any open tab whose board id isn't in the given still-valid set
   * — call whenever the board's board list changes, so a deleted
   * board's tab doesn't linger as a dead reference. */
  pruneTabs: (validBoardIds: Set<string>) => void
  collapseAllSignal: number
  collapseAllElements: () => void
  togglePanel: (panel: Exclude<PanelKind, null>) => void
  closePanel: () => void
  setArmedTool: (tool: ArmedTool) => void
  selectItem: (id: string | null) => void
  /** Shift-click behavior: adds the item to the selection, or removes it if
   * it was already selected. */
  toggleItemInSelection: (id: string) => void
  /** Replaces the whole selection at once (marquee release, select-all). */
  setSelectedItems: (ids: string[]) => void
  selectConnector: (id: string | null) => void
  deselectAll: () => void
  setMarquee: (rect: { x: number; y: number; w: number; h: number } | null) => void
  setConnectorSource: (id: string | null) => void
  startEditing: (id: string) => void
  stopEditing: () => void
  requestFocusItem: (itemId: string) => void
  requestFocusTimeline: (timelineId: string) => void
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebarOpen: true,
  openTabs: [],
  activeTabId: null,
  activePanel: null,
  armedTool: null,
  selectedItemId: null,
  selectedItemIds: [],
  selectedConnectorId: null,
  marquee: null,
  connectorSourceId: null,
  editingItemId: null,
  focusRequest: null,
  timelineFocusRequest: null,

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  openTab: (boardId) => {
    const { openTabs } = get()
    const nextTabs = openTabs.includes(boardId) ? openTabs : [...openTabs, boardId]
    set({ openTabs: nextTabs, activeTabId: boardId })
  },

  closeTab: (boardId) => {
    const { openTabs, activeTabId } = get()
    const nextTabs = openTabs.filter((id) => id !== boardId)
    let nextActive = activeTabId
    if (activeTabId === boardId) {
      nextActive = nextTabs.length > 0 ? (nextTabs[nextTabs.length - 1] ?? null) : null
    }
    set({ openTabs: nextTabs, activeTabId: nextActive ?? null })
  },

  setActiveTab: (boardId) => set({ activeTabId: boardId }),

  pruneTabs: (validBoardIds) => {
    const { openTabs, activeTabId } = get()
    const keep = (id: string): boolean => PSEUDO_TAB_IDS.includes(id) || validBoardIds.has(id)
    const nextTabs = openTabs.filter(keep)
    if (nextTabs.length === openTabs.length) return // nothing to prune
    const nextActive =
      activeTabId && keep(activeTabId) ? activeTabId : (nextTabs[nextTabs.length - 1] ?? null)
    set({ openTabs: nextTabs, activeTabId: nextActive })
  },

  // Bumped to broadcast "collapse everything" to the sidebar's element list.
  // A counter rather than a boolean because the signal is an EVENT, not a
  // state: collapsing twice in a row must fire twice, and the list keeps its
  // own per-item expansion state that this only nudges.
  collapseAllSignal: 0,
  collapseAllElements: () => set((s) => ({ collapseAllSignal: s.collapseAllSignal + 1 })),

  togglePanel: (panel) => set((s) => ({ activePanel: s.activePanel === panel ? null : panel })),

  closePanel: () => set({ activePanel: null }),

  setArmedTool: (tool) => set({ armedTool: tool, connectorSourceId: null }),

  selectItem: (id) =>
    set({
      selectedItemId: id,
      selectedItemIds: id ? [id] : [],
      selectedConnectorId: null,
      editingItemId: null
    }),

  toggleItemInSelection: (id) =>
    set((s) => {
      const has = s.selectedItemIds.includes(id)
      const nextIds = has ? s.selectedItemIds.filter((x) => x !== id) : [...s.selectedItemIds, id]
      return {
        selectedItemIds: nextIds,
        // Deselecting the focused item hands focus to whatever remains, so
        // "the primary item" is never a stale id outside the selection.
        selectedItemId: has ? (nextIds[nextIds.length - 1] ?? null) : id,
        selectedConnectorId: null,
        editingItemId: null
      }
    }),

  setSelectedItems: (ids) =>
    set({
      selectedItemIds: ids,
      selectedItemId: ids[ids.length - 1] ?? null,
      selectedConnectorId: null,
      editingItemId: null
    }),

  selectConnector: (id) =>
    set({
      selectedConnectorId: id,
      selectedItemId: null,
      selectedItemIds: [],
      editingItemId: null
    }),

  deselectAll: () =>
    set({
      selectedItemId: null,
      selectedItemIds: [],
      selectedConnectorId: null,
      editingItemId: null
    }),

  setMarquee: (rect) => set({ marquee: rect }),

  setConnectorSource: (id) => set({ connectorSourceId: id }),

  // Editing always narrows to exactly the item being edited — a multi-item
  // selection has no meaning once you're typing into one of them.
  startEditing: (id) =>
    set({ editingItemId: id, selectedItemId: id, selectedItemIds: [id], selectedConnectorId: null }),
  stopEditing: () => set({ editingItemId: null }),

  requestFocusItem: (itemId) =>
    set((s) => ({ focusRequest: { itemId, token: (s.focusRequest?.token ?? 0) + 1 } })),

  requestFocusTimeline: (timelineId) =>
    set((s) => ({
      timelineFocusRequest: { timelineId, token: (s.timelineFocusRequest?.token ?? 0) + 1 }
    }))
}))
