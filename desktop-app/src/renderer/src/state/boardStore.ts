import { create } from 'zustand'

export interface Board {
  id: string
  name: string
  isHome: boolean
  createdAt: string
  order: number
}

interface BaseItem {
  id: string
  boardId: string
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

export type BoardActivityStatus = 'red' | 'yellow' | 'green'

export interface BoardLinkItem extends BaseItem {
  type: 'board'
  linkedBoardId: string
  activityStatus: BoardActivityStatus
}

export interface TimelineLinkItem extends BaseItem {
  type: 'timeline'
  linkedTimelineId: string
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
  boardId: string
  boardName: string
  nodeId: string
  nodeText: string
  done: boolean
  repeat: TodoRepeat | null
}

// One line of the dashboard's daily schedule. `time` is free text so
// "09:00", "before 6", and "after standup" are all valid.
export interface ManifestoEntry {
  id: string
  time: string
  text: string
  order: number
}

export interface TimelineTodoLink {
  itemId: string
  nodeId: string
}

// A single node on a timeline's tree. `parentId` is null only for the
// auto-created "Start" checkpoint (root of the tree); every other checkpoint
// names exactly one existing checkpoint in the same timeline as its parent.
export interface TimelineCheckpoint {
  id: string
  timelineId: string
  name: string
  date: string
  parentId: string | null
  linkedTodos: TimelineTodoLink[]
  createdAt: string
}

export interface Timeline {
  id: string
  // The board its canvas link item lives on — see TimelineLinkItem.
  boardId: string
  name: string
  order: number
  createdAt: string
  checkpoints: TimelineCheckpoint[]
}

export type Item = TextItem | PostItItem | BoardLinkItem | TimelineLinkItem | TodoListItem
export type ItemType = Item['type']

export type ConnectorStyle = 'straight' | 'elbow' | 'curved'

export interface Connector {
  id: string
  boardId: string
  fromItemId: string
  toItemId: string
  style: ConnectorStyle
}

interface BoardState {
  loaded: boolean
  boards: Board[]
  items: Item[]
  connectors: Connector[]

  load: () => Promise<void>

  createBoard: (name: string) => Promise<Board>
  renameBoard: (id: string, name: string) => Promise<void>
  deleteBoard: (id: string) => Promise<void>

  createItem: (input: Partial<Item> & { boardId: string; type: ItemType }) => Promise<Item>
  updateItem: (id: string, patch: Record<string, unknown>) => Promise<void>
  /** Applies several item patches as one logical edit — used by sidebar
   * grouping, where re-nesting one item also renumbers its new siblings. */
  updateItems: (patches: { id: string; patch: Record<string, unknown> }[]) => Promise<void>
  moveItem: (id: string, x: number, y: number) => Promise<void>
  resizeItem: (id: string, x: number, y: number, w: number, h: number) => Promise<void>
  deleteItem: (id: string) => Promise<void>

  createConnector: (
    boardId: string,
    fromItemId: string,
    toItemId: string,
    style: ConnectorStyle
  ) => Promise<Connector>
  deleteConnector: (id: string) => Promise<void>

  // Bulk-replaces a board's items+connectors — the primitive undo/redo is
  // built on (see useBoardHistory).
  restoreBoardSnapshot: (
    boardId: string,
    snapshot: { items: Item[]; connectors: Connector[] }
  ) => Promise<void>

  // Dashboard daily schedule.
  manifesto: ManifestoEntry[]
  loadManifesto: () => Promise<void>
  addManifestoEntry: () => Promise<void>
  updateManifestoEntry: (id: string, patch: { time?: string; text?: string }) => Promise<void>
  deleteManifestoEntry: (id: string) => Promise<void>
  reorderManifesto: (orderedIds: string[]) => Promise<void>

  // Manual ordering for the dashboard's day to-do list (to-do node ids).
  todoOrder: string[]
  loadTodoOrder: () => Promise<void>
  setTodoOrder: (orderedIds: string[]) => Promise<void>

  // User's display name, shown in the dashboard greeting.
  userName: string
  loadUserName: () => Promise<void>
  setUserName: (name: string) => Promise<void>

  // TimelineBoard.
  timelines: Timeline[]
  loadTimelines: () => Promise<void>
  createTimeline: (name: string, boardId: string) => Promise<Timeline>
  renameTimeline: (id: string, name: string) => Promise<void>
  deleteTimeline: (id: string) => Promise<void>
  createCheckpoint: (input: {
    timelineId: string
    name: string
    date: string
    parentId: string
    linkedTodos?: TimelineTodoLink[]
  }) => Promise<TimelineCheckpoint>
  updateCheckpoint: (
    id: string,
    patch: {
      name?: string
      date?: string
      linkedTodos?: TimelineTodoLink[]
      parentId?: string
    }
  ) => Promise<void>
  deleteCheckpoint: (id: string) => Promise<void>
}

export const useBoardStore = create<BoardState>((set, get) => ({
  loaded: false,
  boards: [],
  items: [],
  connectors: [],
  manifesto: [],
  todoOrder: [],
  userName: 'Ahmed',
  timelines: [],

  load: async () => {
    const state = await window.lifeboard.data.getFullState()
    set({
      boards: state.boards,
      items: state.items,
      connectors: state.connectors,
      timelines: state.timelines,
      loaded: true
    })
  },

  loadManifesto: async () => {
    set({ manifesto: await window.lifeboard.manifesto.list() })
  },
  addManifestoEntry: async () => {
    const entry = await window.lifeboard.manifesto.create({})
    set((s) => ({ manifesto: [...s.manifesto, entry] }))
  },
  updateManifestoEntry: async (id, patch) => {
    // Optimistic: these are keystroke-frequency edits on a text field, so
    // waiting for the IPC round-trip before showing the character would make
    // typing feel laggy.
    set((s) => ({
      manifesto: s.manifesto.map((e) => (e.id === id ? { ...e, ...patch } : e))
    }))
    await window.lifeboard.manifesto.update(id, patch)
  },
  deleteManifestoEntry: async (id) => {
    set((s) => ({ manifesto: s.manifesto.filter((e) => e.id !== id) }))
    await window.lifeboard.manifesto.delete(id)
  },
  reorderManifesto: async (orderedIds) => {
    // Apply locally first so the row lands where it was dropped without a
    // visible round-trip, then let the persisted order be authoritative.
    const rank = new Map(orderedIds.map((id, i) => [id, i]))
    set((s) => ({
      manifesto: [...s.manifesto]
        .map((e) => ({ ...e, order: rank.get(e.id) ?? e.order }))
        .sort((a, b) => a.order - b.order)
    }))
    set({ manifesto: await window.lifeboard.manifesto.reorder(orderedIds) })
  },

  loadTodoOrder: async () => {
    set({ todoOrder: await window.lifeboard.todoOrder.get() })
  },
  setTodoOrder: async (orderedIds) => {
    // Applied locally first so the dropped row stays where it landed rather
    // than snapping back for a frame while the write round-trips.
    set({ todoOrder: orderedIds })
    set({ todoOrder: await window.lifeboard.todoOrder.set(orderedIds) })
  },

  loadUserName: async () => {
    const settings = await window.lifeboard.settings.get()
    if (typeof settings?.userName === 'string' && settings.userName) {
      set({ userName: settings.userName })
    }
  },
  setUserName: async (name) => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === get().userName) return
    set({ userName: trimmed })
    await window.lifeboard.settings.update({ userName: trimmed })
  },

  createBoard: async (name) => {
    const board = await window.lifeboard.boards.create(name)
    set((s) => ({ boards: [...s.boards, board] }))
    return board
  },
  renameBoard: async (id, name) => {
    await window.lifeboard.boards.rename(id, name)
    set((s) => ({ boards: s.boards.map((sec) => (sec.id === id ? { ...sec, name } : sec)) }))
  },
  deleteBoard: async (id) => {
    await window.lifeboard.boards.delete(id)
    set((s) => ({
      boards: s.boards.filter((sec) => sec.id !== id),
      items: s.items.filter((i) => i.boardId !== id),
      connectors: s.connectors.filter((c) => c.boardId !== id)
    }))
  },

  createItem: async (input) => {
    const item = await window.lifeboard.items.create(input)
    set((s) => ({ items: [...s.items, item] }))
    // Creating a board-link pill may have auto-created its linked Board
    // on the main side — pull the fresh board list so the sidebar picks
    // it up immediately rather than waiting for some unrelated reload.
    if (item.type === 'board') {
      const boards = await window.lifeboard.boards.list()
      set({ boards })
    }
    // Same reasoning for a timeline-link pill and its auto-created Timeline.
    if (item.type === 'timeline') {
      const timelines = await window.lifeboard.timelines.list()
      set({ timelines })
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
    // Deleting a board-link pill cascades on the main side into deleting
    // its whole linked Board (and that board's own items/connectors/
    // dangling pills elsewhere) — re-fetch full state rather than trying to
    // replicate that cascade locally, since it can touch data far outside
    // just this one item.
    if (deleted?.type === 'board') {
      await useBoardStore.getState().load()
    }
    // Same reasoning for a timeline-link pill cascading into its Timeline.
    if (deleted?.type === 'timeline') {
      await useBoardStore.getState().load()
    }
  },

  createConnector: async (boardId, fromItemId, toItemId, style) => {
    const connector = await window.lifeboard.connectors.create({
      boardId,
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

  restoreBoardSnapshot: async (boardId, snapshot) => {
    await window.lifeboard.items.replaceBoardItems(boardId, snapshot.items, snapshot.connectors)
    set((s) => ({
      items: [...s.items.filter((i) => i.boardId !== boardId), ...snapshot.items],
      connectors: [...s.connectors.filter((c) => c.boardId !== boardId), ...snapshot.connectors]
    }))
  },

  loadTimelines: async () => {
    set({ timelines: await window.lifeboard.timelines.list() })
  },
  createTimeline: async (name, boardId) => {
    const timeline = await window.lifeboard.timelines.create(name, boardId)
    set((s) => ({ timelines: [...s.timelines, timeline] }))
    return timeline
  },
  renameTimeline: async (id, name) => {
    await window.lifeboard.timelines.rename(id, name)
    set((s) => ({ timelines: s.timelines.map((t) => (t.id === id ? { ...t, name } : t)) }))
  },
  deleteTimeline: async (id) => {
    await window.lifeboard.timelines.delete(id)
    set((s) => ({ timelines: s.timelines.filter((t) => t.id !== id) }))
  },
  createCheckpoint: async (input) => {
    const checkpoint = await window.lifeboard.checkpoints.create(input)
    set((s) => ({
      timelines: s.timelines.map((t) =>
        t.id === input.timelineId ? { ...t, checkpoints: [...t.checkpoints, checkpoint] } : t
      )
    }))
    return checkpoint
  },
  updateCheckpoint: async (id, patch) => {
    const updated = await window.lifeboard.checkpoints.update(id, patch)
    set((s) => ({
      timelines: s.timelines.map((t) => ({
        ...t,
        checkpoints: t.checkpoints.map((c) => (c.id === id ? updated : c))
      }))
    }))
  },
  deleteCheckpoint: async (id) => {
    await window.lifeboard.checkpoints.delete(id)
    set((s) => ({
      timelines: s.timelines.map((t) => ({
        ...t,
        checkpoints: t.checkpoints.filter((c) => c.id !== id)
      }))
    }))
  }
}))

// NOTE: deadlines are deliberately NOT stored here. They are derived from
// `items` via useDeadlines() / selectDeadlines(). A cached copy used to live
// in this store and went stale the moment a to-do was checked on a canvas,
// because only the views that happened to remount re-fetched it.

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
