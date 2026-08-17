import { create } from 'zustand'

export interface Section {
  id: string
  name: string
  isHome: boolean
  createdAt: string
  order: number
}

interface BaseItem {
  id: string
  sectionId: string
  x: number
  y: number
  w: number
  h: number
  zIndex: number
  // Sidebar-outline grouping only — see the schema's BaseItemFields. These
  // describe how the Canvas element list nests and orders this item; they
  // have no effect on the canvas itself.
  parentId: string | null
  listOrder: number
  createdAt: string
  updatedAt: string
}

export interface TextItem extends BaseItem {
  type: 'text'
  name: string
  content: any
  fontFamily: string
  /** Base font size for the card, in px. */
  fontSize: number
}

export type PostItColor = 'yellow' | 'blue' | 'pink'

export interface PostItItem extends BaseItem {
  type: 'postit'
  name: string
  text: string
  color: PostItColor
}

export type SectionActivityStatus = 'red' | 'yellow' | 'green'

export interface SectionLinkItem extends BaseItem {
  type: 'section'
  linkedSectionId: string
  activityStatus: SectionActivityStatus
}

export type TodoRepeat = 'daily' | 'weekly' | 'monthly' | 'annually'

export interface TodoDeadline {
  id: string
  date: string
  // null = one-off. A repeating deadline is rolled forward to the current
  // period (and its node unchecked) by the main process — see todoRepeat.ts.
  repeat: TodoRepeat | null
}

export interface TodoNode {
  id: string
  text: string
  done: boolean
  deadline: TodoDeadline | null
  children: TodoNode[]
}

export interface TodoListItem extends BaseItem {
  type: 'todo'
  name: string
  children: TodoNode[]
}

export interface DeadlineRef {
  deadlineId: string
  date: string
  itemId: string
  itemName: string
  sectionId: string
  sectionName: string
  nodeId: string
  nodeText: string
  done: boolean
  repeat: TodoRepeat | null
}

export type Item = TextItem | PostItItem | SectionLinkItem | TodoListItem
export type ItemType = Item['type']

export type ConnectorStyle = 'straight' | 'elbow' | 'curved'

export interface Connector {
  id: string
  sectionId: string
  fromItemId: string
  toItemId: string
  style: ConnectorStyle
}

interface BoardState {
  loaded: boolean
  sections: Section[]
  items: Item[]
  connectors: Connector[]

  load: () => Promise<void>

  createSection: (name: string) => Promise<Section>
  renameSection: (id: string, name: string) => Promise<void>
  deleteSection: (id: string) => Promise<void>

  createItem: (input: Partial<Item> & { sectionId: string; type: ItemType }) => Promise<Item>
  updateItem: (id: string, patch: Record<string, unknown>) => Promise<void>
  /** Applies several item patches as one logical edit — used by sidebar
   * grouping, where re-nesting one item also renumbers its new siblings. */
  updateItems: (patches: { id: string; patch: Record<string, unknown> }[]) => Promise<void>
  moveItem: (id: string, x: number, y: number) => Promise<void>
  resizeItem: (id: string, x: number, y: number, w: number, h: number) => Promise<void>
  deleteItem: (id: string) => Promise<void>

  createConnector: (
    sectionId: string,
    fromItemId: string,
    toItemId: string,
    style: ConnectorStyle
  ) => Promise<Connector>
  deleteConnector: (id: string) => Promise<void>

  // Bulk-replaces a section's items+connectors — the primitive undo/redo is
  // built on (see useSectionHistory).
  restoreSectionSnapshot: (
    sectionId: string,
    snapshot: { items: Item[]; connectors: Connector[] }
  ) => Promise<void>

  deadlines: DeadlineRef[]
  refreshDeadlines: () => Promise<void>
}

export const useBoardStore = create<BoardState>((set) => ({
  loaded: false,
  sections: [],
  items: [],
  connectors: [],
  deadlines: [],

  load: async () => {
    const state = await window.lifeboard.data.getFullState()
    set({
      sections: state.sections,
      items: state.items,
      connectors: state.connectors,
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
    set((s) => ({
      sections: s.sections.filter((sec) => sec.id !== id),
      items: s.items.filter((i) => i.sectionId !== id),
      connectors: s.connectors.filter((c) => c.sectionId !== id)
    }))
  },

  createItem: async (input) => {
    const item = await window.lifeboard.items.create(input)
    set((s) => ({ items: [...s.items, item] }))
    // Creating a section-link pill may have auto-created its linked Section
    // on the main side — pull the fresh section list so the sidebar picks
    // it up immediately rather than waiting for some unrelated reload.
    if (item.type === 'section') {
      const sections = await window.lifeboard.sections.list()
      set({ sections })
    }
    return item
  },
  updateItem: async (id, patch) => {
    const updated = await window.lifeboard.items.update(id, patch)
    set((s) => ({ items: s.items.map((i) => (i.id === id ? updated : i)) }))
  },
  updateItems: async (patches) => {
    if (patches.length === 0) return
    // Sequential rather than Promise.all: each update round-trips through the
    // same main-side board object, and interleaving them risks two handlers
    // reading the same pre-update state and one clobbering the other.
    const updated = new Map<string, Item>()
    for (const { id, patch } of patches) {
      updated.set(id, await window.lifeboard.items.update(id, patch))
    }
    set((s) => ({ items: s.items.map((i) => updated.get(i.id) ?? i) }))
  },
  moveItem: async (id, x, y) => {
    const updated = await window.lifeboard.items.move(id, x, y)
    set((s) => ({ items: s.items.map((i) => (i.id === id ? updated : i)) }))
  },
  resizeItem: async (id, x, y, w, h) => {
    const updated = await window.lifeboard.items.resize(id, x, y, w, h)
    set((s) => ({ items: s.items.map((i) => (i.id === id ? updated : i)) }))
  },
  deleteItem: async (id) => {
    const deleted = useBoardStore.getState().items.find((i) => i.id === id)
    await window.lifeboard.items.delete(id)
    set((s) => ({
      items: s.items.filter((i) => i.id !== id),
      connectors: s.connectors.filter((c) => c.fromItemId !== id && c.toItemId !== id)
    }))
    // Deleting a section-link pill cascades on the main side into deleting
    // its whole linked Section (and that section's own items/connectors/
    // dangling pills elsewhere) — re-fetch full state rather than trying to
    // replicate that cascade locally, since it can touch data far outside
    // just this one item.
    if (deleted?.type === 'section') {
      await useBoardStore.getState().load()
    }
  },

  createConnector: async (sectionId, fromItemId, toItemId, style) => {
    const connector = await window.lifeboard.connectors.create({
      sectionId,
      fromItemId,
      toItemId,
      style
    })
    set((s) => ({ connectors: [...s.connectors, connector] }))
    return connector
  },
  deleteConnector: async (id) => {
    await window.lifeboard.connectors.delete(id)
    set((s) => ({ connectors: s.connectors.filter((c) => c.id !== id) }))
  },

  restoreSectionSnapshot: async (sectionId, snapshot) => {
    await window.lifeboard.items.replaceSectionItems(sectionId, snapshot.items, snapshot.connectors)
    set((s) => ({
      items: [...s.items.filter((i) => i.sectionId !== sectionId), ...snapshot.items],
      connectors: [...s.connectors.filter((c) => c.sectionId !== sectionId), ...snapshot.connectors]
    }))
  },

  refreshDeadlines: async () => {
    const deadlines = await window.lifeboard.deadlines.aggregate()
    set({ deadlines })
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
