import fs from 'node:fs'
import path from 'node:path'
import { nanoid } from 'nanoid'
import {
  BoardDocumentSchema,
  SettingsSchema,
  createEmptyBoardDocument,
  createDefaultSettings,
  CURRENT_SCHEMA_VERSION,
  type BoardDocument,
  type Settings,
  type Board,
  type Item,
  type ItemType,
  type Connector,
  type ConnectorStyle,
  type TodoNode,
  type ManifestoEntry,
  type Timeline,
  type TimelineCheckpoint
} from './schema'
import { getBoardFilePath, getBoardBackupFilePath, getSettingsFilePath, getDataDir } from './paths'
import { runMigrations, BOARD_MIGRATIONS, SETTINGS_MIGRATIONS } from './migrations/index'
import { rollRepeatingDeadlines, todayKey } from './todoRepeat'

const WRITE_DEBOUNCE_MS = 300

type ChangeListener = (event: {
  scope: 'board' | 'item' | 'connector' | 'timeline'
  id: string
  boardId: string
}) => void

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath)
  fs.mkdirSync(dir, { recursive: true })
  const tmpPath = `${filePath}.tmp`
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8')
  fs.renameSync(tmpPath, filePath)
}

function loadJsonSafe(filePath: string): unknown | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf-8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

class BoardStore {
  private board: BoardDocument
  private settings: Settings
  private boardDirty = false
  private settingsDirty = false
  private boardWriteTimer: NodeJS.Timeout | null = null
  private settingsWriteTimer: NodeJS.Timeout | null = null
  private listeners: ChangeListener[] = []

  constructor() {
    this.board = this.loadBoard()
    this.settings = this.loadSettings()
  }

  // ---- lifecycle ----

  private loadBoard(): BoardDocument {
    const boardPath = getBoardFilePath()
    const raw = loadJsonSafe(boardPath)
    if (raw) {
      try {
        const migrated = runMigrations(raw, BOARD_MIGRATIONS, CURRENT_SCHEMA_VERSION)
        return BoardDocumentSchema.parse(migrated)
      } catch (err) {
        console.error('[BoardStore] board.json failed validation, trying backup', err)
        const backup = loadJsonSafe(getBoardBackupFilePath())
        if (backup) {
          try {
            return BoardDocumentSchema.parse(
              runMigrations(backup, BOARD_MIGRATIONS, CURRENT_SCHEMA_VERSION)
            )
          } catch (backupErr) {
            console.error('[BoardStore] backup also failed validation', backupErr)
          }
        }
        try {
          fs.mkdirSync(getDataDir(), { recursive: true })
          fs.renameSync(boardPath, `${boardPath}.corrupt-${Date.now()}`)
        } catch {
          // best effort
        }
      }
    }
    return createEmptyBoardDocument()
  }

  private loadSettings(): Settings {
    const settingsPath = getSettingsFilePath()
    const raw = loadJsonSafe(settingsPath)
    if (raw) {
      try {
        const migrated = runMigrations(raw, SETTINGS_MIGRATIONS, CURRENT_SCHEMA_VERSION)
        return SettingsSchema.parse(migrated)
      } catch (err) {
        console.error('[BoardStore] settings.json failed validation, using defaults', err)
      }
    }
    return createDefaultSettings()
  }

  private scheduleBoardWrite(): void {
    this.boardDirty = true
    if (this.boardWriteTimer) return
    this.boardWriteTimer = setTimeout(() => this.flushBoard(), WRITE_DEBOUNCE_MS)
  }

  private scheduleSettingsWrite(): void {
    this.settingsDirty = true
    if (this.settingsWriteTimer) return
    this.settingsWriteTimer = setTimeout(() => this.flushSettings(), WRITE_DEBOUNCE_MS)
  }

  flushBoard(): void {
    if (this.boardWriteTimer) {
      clearTimeout(this.boardWriteTimer)
      this.boardWriteTimer = null
    }
    if (!this.boardDirty) return
    const boardPath = getBoardFilePath()
    try {
      if (fs.existsSync(boardPath)) {
        fs.copyFileSync(boardPath, getBoardBackupFilePath())
      }
    } catch {
      // best effort backup
    }
    atomicWriteJson(boardPath, this.board)
    this.boardDirty = false
  }

  flushSettings(): void {
    if (this.settingsWriteTimer) {
      clearTimeout(this.settingsWriteTimer)
      this.settingsWriteTimer = null
    }
    if (!this.settingsDirty) return
    const settingsPath = getSettingsFilePath()
    atomicWriteJson(settingsPath, this.settings)
    try {
      fs.chmodSync(settingsPath, 0o600)
    } catch {
      // best effort on platforms without POSIX perms
    }
    this.settingsDirty = false
  }

  flushAll(): void {
    this.flushBoard()
    this.flushSettings()
  }

  onChange(listener: ChangeListener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  private emit(event: Parameters<ChangeListener>[0]): void {
    for (const l of this.listeners) l(event)
  }

  // ---- manifesto (dashboard daily schedule) ----

  listManifesto(): ManifestoEntry[] {
    return [...this.board.manifesto].sort((a, b) => a.order - b.order)
  }

  createManifestoEntry(input: { time?: string; text?: string }): ManifestoEntry {
    const maxOrder = this.board.manifesto.reduce((max, e) => Math.max(max, e.order + 1), 0)
    const entry: ManifestoEntry = {
      id: nanoid(10),
      time: input.time ?? '',
      text: input.text ?? '',
      order: maxOrder
    }
    this.board.manifesto = [...this.board.manifesto, entry]
    this.scheduleBoardWrite()
    return entry
  }

  updateManifestoEntry(id: string, patch: { time?: string; text?: string }): ManifestoEntry | null {
    let updated: ManifestoEntry | null = null
    this.board.manifesto = this.board.manifesto.map((e) => {
      if (e.id !== id) return e
      updated = { ...e, ...patch }
      return updated
    })
    if (updated) this.scheduleBoardWrite()
    return updated
  }

  deleteManifestoEntry(id: string): void {
    const before = this.board.manifesto.length
    this.board.manifesto = this.board.manifesto.filter((e) => e.id !== id)
    if (this.board.manifesto.length !== before) this.scheduleBoardWrite()
  }

  // Rewrites the whole ordering from an explicit id sequence — how the
  // dashboard's drag-reorder commits. Any entry the caller didn't mention
  // (a stale client list) is appended after the named ones in its existing
  // relative order rather than dropped or left to collide with a new rank.
  reorderManifesto(orderedIds: string[]): ManifestoEntry[] {
    const rank = new Map(orderedIds.map((id, i) => [id, i]))
    const named = this.board.manifesto.filter((e) => rank.has(e.id))
    const unnamed = this.board.manifesto
      .filter((e) => !rank.has(e.id))
      .sort((a, b) => a.order - b.order)

    const reordered = [
      ...named.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!),
      ...unnamed
    ].map((e, i) => ({ ...e, order: i }))

    this.board.manifesto = reordered
    this.scheduleBoardWrite()
    return this.listManifesto()
  }

  // ---- dashboard to-do ordering ----

  getTodoOrder(): string[] {
    return [...this.board.todoOrder]
  }

  // Stores the dashboard day-list sequence as to-do node ids. Replaces the
  // stored order wholesale; ids for to-dos that no longer exist are harmless
  // (readers ignore unknown ids), so no pruning is needed on write.
  setTodoOrder(orderedIds: string[]): string[] {
    this.board.todoOrder = [...orderedIds]
    this.scheduleBoardWrite()
    return this.getTodoOrder()
  }

  // ---- timelines ----

  listTimelines(): Timeline[] {
    return [...this.board.timelines].sort((a, b) => a.order - b.order)
  }

  // A new timeline always starts with one "Start" checkpoint — the root of
  // its tree — dated today, unlinked, un-deletable, un-reparentable.
  createTimeline(name: string, boardId: string): Timeline {
    const maxOrder = this.board.timelines.reduce((m, t) => Math.max(m, t.order), -1)
    const now = new Date().toISOString()
    const timelineId = nanoid(10)
    const start: TimelineCheckpoint = {
      id: nanoid(10),
      timelineId,
      name: 'Start',
      date: todayKey(new Date()),
      parentId: null,
      linkedTodo: null,
      createdAt: now
    }
    const timeline: Timeline = {
      id: timelineId,
      boardId,
      name,
      order: maxOrder + 1,
      createdAt: now,
      checkpoints: [start]
    }
    this.board.timelines.push(timeline)
    this.scheduleBoardWrite()
    this.emit({ scope: 'timeline', id: timeline.id, boardId: timeline.boardId })
    return timeline
  }

  renameTimeline(id: string, name: string): void {
    const timeline = this.board.timelines.find((t) => t.id === id)
    if (!timeline) throw new Error(`Timeline not found: ${id}`)
    timeline.name = name
    this.scheduleBoardWrite()
    this.emit({ scope: 'timeline', id, boardId: timeline.boardId })
  }

  deleteTimeline(id: string): void {
    const timeline = this.board.timelines.find((t) => t.id === id)
    if (!timeline) return
    this.board.timelines = this.board.timelines.filter((t) => t.id !== id)
    // Any timeline-link pill elsewhere pointing at this now-deleted timeline
    // would be a dangling link — remove those pills too, mirroring
    // deleteBoard's cleanup of dangling board-link pills.
    this.board.items = this.board.items.filter(
      (i) => !(i.type === 'timeline' && i.linkedTimelineId === id)
    )
    this.scheduleBoardWrite()
    this.emit({ scope: 'timeline', id, boardId: timeline.boardId })
  }

  createCheckpoint(input: {
    timelineId: string
    name: string
    date: string
    parentId: string
    linkedTodo?: { itemId: string; nodeId: string } | null
  }): TimelineCheckpoint {
    const timeline = this.board.timelines.find((t) => t.id === input.timelineId)
    if (!timeline) throw new Error(`Timeline not found: ${input.timelineId}`)
    const parent = timeline.checkpoints.find((c) => c.id === input.parentId)
    if (!parent) throw new Error(`Parent checkpoint not found: ${input.parentId}`)

    const checkpoint: TimelineCheckpoint = {
      id: nanoid(10),
      timelineId: timeline.id,
      name: input.name,
      date: input.date,
      parentId: input.parentId,
      linkedTodo: input.linkedTodo ?? null,
      createdAt: new Date().toISOString()
    }
    timeline.checkpoints.push(checkpoint)
    this.scheduleBoardWrite()
    this.emit({ scope: 'timeline', id: timeline.id, boardId: timeline.id })
    return checkpoint
  }

  updateCheckpoint(
    id: string,
    patch: {
      name?: string
      date?: string
      linkedTodo?: { itemId: string; nodeId: string } | null
      parentId?: string
    }
  ): TimelineCheckpoint {
    for (const timeline of this.board.timelines) {
      const checkpoint = timeline.checkpoints.find((c) => c.id === id)
      if (!checkpoint) continue
      // The Start checkpoint's date/link/parent are fixed invariants (today,
      // no link, root of the tree) — only its containing timeline can be
      // renamed, not Start itself in isolation, so patches to it are
      // silently limited to name.
      const isStart = checkpoint.parentId === null

      let nextParentId = checkpoint.parentId
      if (!isStart && patch.parentId !== undefined && patch.parentId !== checkpoint.parentId) {
        if (patch.parentId === id) {
          throw new Error('A checkpoint cannot be its own parent')
        }
        const newParent = timeline.checkpoints.find((c) => c.id === patch.parentId)
        if (!newParent) throw new Error(`Parent checkpoint not found: ${patch.parentId}`)
        // Re-parenting under one of this checkpoint's own descendants would
        // create a cycle — walk up from the proposed parent and reject if
        // it passes through the checkpoint being moved.
        let cursor: string | null = newParent.id
        while (cursor !== null) {
          if (cursor === id) {
            throw new Error('Cannot move a checkpoint under its own descendant')
          }
          cursor = timeline.checkpoints.find((c) => c.id === cursor)?.parentId ?? null
        }
        nextParentId = patch.parentId
      }

      Object.assign(checkpoint, {
        name: patch.name ?? checkpoint.name,
        date: isStart ? checkpoint.date : (patch.date ?? checkpoint.date),
        linkedTodo: isStart ? null : (patch.linkedTodo ?? checkpoint.linkedTodo),
        parentId: nextParentId
      })
      this.scheduleBoardWrite()
      this.emit({ scope: 'timeline', id: timeline.id, boardId: timeline.id })
      return checkpoint
    }
    throw new Error(`Checkpoint not found: ${id}`)
  }

  deleteCheckpoint(id: string): void {
    for (const timeline of this.board.timelines) {
      const checkpoint = timeline.checkpoints.find((c) => c.id === id)
      if (!checkpoint) continue
      if (checkpoint.parentId === null) throw new Error('Cannot delete the Start checkpoint')
      const hasChildren = timeline.checkpoints.some((c) => c.parentId === id)
      if (hasChildren) throw new Error('Cannot delete a checkpoint with children — delete leaves first')
      timeline.checkpoints = timeline.checkpoints.filter((c) => c.id !== id)
      this.scheduleBoardWrite()
      this.emit({ scope: 'timeline', id: timeline.id, boardId: timeline.id })
      return
    }
  }

  // ---- repeating deadlines ----

  // Advances every repeating to-do deadline that has fallen into a past
  // period, clearing `done` so the task reappears outstanding. Returns the
  // ids of the boards whose items changed (empty when nothing was due),
  // so callers can emit change events only where needed.
  //
  // Runs on demand rather than on a timer at the moment of rollover: the app
  // may well be closed at midnight, so correctness has to come from
  // comparing dates whenever we look, not from firing at the right instant.
  rollRepeatingTodos(now: Date = new Date()): string[] {
    const today = todayKey(now)
    const touchedBoards = new Set<string>()
    let anyChanged = false

    this.board.items = this.board.items.map((item) => {
      if (item.type !== 'todo') return item
      const { nodes, changed } = rollRepeatingDeadlines(item.children, today)
      if (!changed) return item
      anyChanged = true
      touchedBoards.add(item.boardId)
      return { ...item, children: nodes, updatedAt: new Date().toISOString() }
    })

    if (anyChanged) {
      this.scheduleBoardWrite()
      // Renderers refetch full state on any change event, so one emit per
      // affected board is enough to refresh the canvas, calendar and
      // alerts panel together.
      for (const boardId of touchedBoards) {
        this.emit({ scope: 'item', id: boardId, boardId })
      }
    }
    return [...touchedBoards]
  }

  // ---- reads ----

  getFullState(): {
    boards: Board[]
    items: Item[]
    connectors: Connector[]
    timelines: Timeline[]
    settings: Settings
  } {
    return {
      boards: this.board.boards,
      items: this.board.items,
      connectors: this.board.connectors,
      timelines: this.board.timelines,
      settings: this.settings
    }
  }

  listBoards(): Board[] {
    return [...this.board.boards].sort((a, b) => a.order - b.order)
  }

  getSettings(): Settings {
    return this.settings
  }

  // ---- board mutations ----

  createBoard(name: string): Board {
    const maxOrder = this.board.boards.reduce((m, s) => Math.max(m, s.order), -1)
    const board: Board = {
      id: nanoid(10),
      name,
      isHome: false,
      createdAt: new Date().toISOString(),
      order: maxOrder + 1
    }
    this.board.boards.push(board)
    this.scheduleBoardWrite()
    this.emit({ scope: 'board', id: board.id, boardId: board.id })
    return board
  }

  renameBoard(id: string, name: string): void {
    const board = this.board.boards.find((s) => s.id === id)
    if (!board) throw new Error(`Board not found: ${id}`)
    board.name = name
    this.scheduleBoardWrite()
    this.emit({ scope: 'board', id, boardId: id })
  }

  deleteBoard(id: string): void {
    const board = this.board.boards.find((s) => s.id === id)
    if (board?.isHome) throw new Error('Cannot delete the Home board')
    const itemIds = new Set(this.board.items.filter((i) => i.boardId === id).map((i) => i.id))
    this.board.items = this.board.items.filter((i) => i.boardId !== id)
    this.board.connectors = this.board.connectors.filter(
      (c) => !itemIds.has(c.fromItemId) && !itemIds.has(c.toItemId) && c.boardId !== id
    )
    this.board.boards = this.board.boards.filter((s) => s.id !== id)
    // Any board-link pill elsewhere pointing at this now-deleted board
    // would be a dangling link — remove those pills too.
    this.board.items = this.board.items.filter(
      (i) => !(i.type === 'board' && i.linkedBoardId === id)
    )
    this.scheduleBoardWrite()
    this.emit({ scope: 'board', id, boardId: id })
  }

  // ---- item mutations ----

  // Next free sidebar-list slot at the top level of a board, so a newly
  // created item lands at the end of the list rather than colliding with an
  // existing item's order.
  private nextListOrder(boardId: string): number {
    const siblings = this.board.items.filter((i) => i.boardId === boardId && !i.parentId)
    return siblings.reduce((max, i) => Math.max(max, i.listOrder + 1), 0)
  }

  createItem(input: {
    boardId: string
    type: ItemType
    x?: number
    y?: number
    w?: number
    h?: number
    [key: string]: unknown
  }): Item {
    const now = new Date().toISOString()
    const defaultsByType: Record<ItemType, { w: number; h: number }> = {
      text: { w: 260, h: 100 },
      postit: { w: 180, h: 180 },
      board: { w: 140, h: 34 },
      timeline: { w: 140, h: 34 },
      todo: { w: 280, h: 120 }
    }
    const dims = defaultsByType[input.type]
    const base = {
      id: nanoid(10),
      boardId: input.boardId,
      x: input.x ?? 40,
      y: input.y ?? 40,
      w: input.w ?? dims.w,
      h: input.h ?? dims.h,
      zIndex: 0,
      // New items start ungrouped, at the end of the board's sidebar list.
      parentId: null,
      listOrder: this.nextListOrder(input.boardId),
      createdAt: now,
      updatedAt: now
    }

    const defaultNamesByType: Record<'text' | 'postit' | 'todo', string> = {
      text: 'Text',
      postit: 'Post-it',
      todo: 'To-do List'
    }

    let item: Item
    switch (input.type) {
      case 'text':
        item = {
          ...base,
          type: 'text',
          name: (input.name as string) ?? `${defaultNamesByType.text} ${base.id.slice(0, 4)}`,
          content: input.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
          fontFamily: (input.fontFamily as string) ?? 'Inter, system-ui, sans-serif',
          fontSize: (input.fontSize as number) ?? 14
        }
        break
      case 'postit':
        item = {
          ...base,
          type: 'postit',
          name: (input.name as string) ?? `${defaultNamesByType.postit} ${base.id.slice(0, 4)}`,
          text: (input.text as string) ?? '',
          color: (input.color as 'yellow' | 'blue' | 'pink') ?? 'yellow'
        }
        break
      case 'board': {
        const name = (input.name as string) ?? 'New Board'
        const linkedBoardId =
          (input.linkedBoardId as string | undefined) ?? this.createBoard(name).id
        item = {
          ...base,
          type: 'board',
          linkedBoardId,
          activityStatus: (input.activityStatus as 'red' | 'yellow' | 'green') ?? 'green'
        }
        break
      }
      case 'timeline': {
        const name = (input.name as string) ?? 'New Timeline'
        const linkedTimelineId =
          (input.linkedTimelineId as string | undefined) ??
          this.createTimeline(name, input.boardId).id
        item = {
          ...base,
          type: 'timeline',
          linkedTimelineId
        }
        break
      }
      case 'todo':
        item = {
          ...base,
          type: 'todo',
          name: (input.name as string) ?? `${defaultNamesByType.todo} ${base.id.slice(0, 4)}`,
          children: (input.children as TodoNode[]) ?? []
        }
        break
    }

    this.board.items.push(item)
    this.scheduleBoardWrite()
    this.emit({ scope: 'item', id: item.id, boardId: item.boardId })
    return item
  }

  updateItem(id: string, patch: Record<string, unknown>): Item {
    const idx = this.board.items.findIndex((i) => i.id === id)
    if (idx === -1) throw new Error(`Item not found: ${id}`)
    const existing = this.board.items[idx]!
    const updated = {
      ...existing,
      ...patch,
      id: existing.id,
      type: existing.type,
      updatedAt: new Date().toISOString()
    } as Item
    this.board.items[idx] = updated
    this.scheduleBoardWrite()
    this.emit({ scope: 'item', id, boardId: updated.boardId })
    return updated
  }

  moveItem(id: string, x: number, y: number): Item {
    return this.updateItem(id, { x, y })
  }

  resizeItem(id: string, x: number, y: number, w: number, h: number): Item {
    return this.updateItem(id, { x, y, w, h })
  }

  deleteItem(id: string): void {
    const item = this.board.items.find((i) => i.id === id)
    if (!item) return

    // A board-link pill's lifecycle IS its Board's lifecycle — deleting
    // the pill must also delete the underlying Board record (and that
    // board's own items/connectors/dangling pills elsewhere), otherwise
    // the Board keeps existing forever with no pill pointing at it. This
    // also removes the pill item itself via deleteBoard's dangling-link
    // cleanup, so no separate item removal is needed in this branch.
    if (item.type === 'board') {
      this.deleteBoard(item.linkedBoardId)
      return
    }

    // A timeline-link pill's lifecycle IS its Timeline's lifecycle — same
    // reasoning as the board case above. deleteTimeline's dangling-link
    // cleanup removes this pill itself, so no separate item removal here.
    if (item.type === 'timeline') {
      this.deleteTimeline(item.linkedTimelineId)
      return
    }

    this.board.items = this.board.items
      .filter((i) => i.id !== id)
      // Sidebar grouping only nests the LIST, so deleting a group parent must
      // not take its children with it (the canvas items are independent and
      // still exist). Promote them into the deleted item's place instead —
      // otherwise they'd keep a parentId pointing at nothing and disappear
      // from the list entirely.
      .map((i) =>
        i.parentId === id ? { ...i, parentId: item.parentId, updatedAt: new Date().toISOString() } : i
      )
    this.board.connectors = this.board.connectors.filter(
      (c) => c.fromItemId !== id && c.toItemId !== id
    )
    this.scheduleBoardWrite()
    this.emit({ scope: 'item', id, boardId: item.boardId })
  }

  // ---- connector mutations ----

  createConnector(input: {
    boardId: string
    fromItemId: string
    toItemId: string
    style?: ConnectorStyle
  }): Connector {
    const connector: Connector = {
      id: nanoid(10),
      boardId: input.boardId,
      fromItemId: input.fromItemId,
      toItemId: input.toItemId,
      style: input.style ?? 'straight'
    }
    this.board.connectors.push(connector)
    this.scheduleBoardWrite()
    this.emit({ scope: 'connector', id: connector.id, boardId: connector.boardId })
    return connector
  }

  deleteConnector(id: string): void {
    const connector = this.board.connectors.find((c) => c.id === id)
    if (!connector) return
    this.board.connectors = this.board.connectors.filter((c) => c.id !== id)
    this.scheduleBoardWrite()
    this.emit({ scope: 'connector', id, boardId: connector.boardId })
  }

  // Bulk-replaces every item and connector belonging to a board with the
  // given lists — the primitive undo/redo is built on (restoring a prior
  // snapshot wholesale rather than inverting each mutation individually).
  replaceBoardItems(boardId: string, items: Item[], connectors: Connector[]): void {
    this.board.items = [
      ...this.board.items.filter((i) => i.boardId !== boardId),
      ...items
    ]
    this.board.connectors = [
      ...this.board.connectors.filter((c) => c.boardId !== boardId),
      ...connectors
    ]
    this.scheduleBoardWrite()
    this.emit({ scope: 'item', id: boardId, boardId })
  }

  // ---- settings mutations ----

  updateSettings(patch: Partial<Settings>): Settings {
    this.settings = SettingsSchema.parse({
      ...this.settings,
      ...patch,
      appearance: { ...this.settings.appearance, ...patch.appearance },
      ai: {
        ...this.settings.ai,
        ...patch.ai,
        anthropic: { ...this.settings.ai.anthropic, ...patch.ai?.anthropic },
        openai: { ...this.settings.ai.openai, ...patch.ai?.openai },
        ollama: { ...this.settings.ai.ollama, ...patch.ai?.ollama }
      }
    })
    this.scheduleSettingsWrite()
    return this.settings
  }

  // ---- generic dispatcher (shared by renderer IPC handlers and, later, an MCP host-bridge) ----

  handleAction(action: string, payload: any): unknown {
    switch (action) {
      case 'boards:create':
        return this.createBoard(payload.name)
      case 'boards:rename':
        this.renameBoard(payload.id, payload.name)
        return undefined
      case 'boards:delete':
        this.deleteBoard(payload.id)
        return undefined
      case 'boards:list':
        return this.listBoards()
      case 'items:create':
        return this.createItem(payload)
      case 'items:update':
        return this.updateItem(payload.id, payload.patch)
      case 'items:move':
        return this.moveItem(payload.id, payload.x, payload.y)
      case 'items:resize':
        return this.resizeItem(payload.id, payload.x, payload.y, payload.w, payload.h)
      case 'items:delete':
        this.deleteItem(payload.id)
        return undefined
      case 'connectors:create':
        return this.createConnector(payload)
      case 'connectors:delete':
        this.deleteConnector(payload.id)
        return undefined
      case 'items:replaceBoardItems':
        this.replaceBoardItems(payload.boardId, payload.items, payload.connectors)
        return undefined
      case 'timelines:list':
        return this.listTimelines()
      case 'timelines:create':
        return this.createTimeline(payload.name, payload.boardId)
      case 'timelines:rename':
        this.renameTimeline(payload.id, payload.name)
        return undefined
      case 'timelines:delete':
        this.deleteTimeline(payload.id)
        return undefined
      case 'checkpoints:create':
        return this.createCheckpoint(payload)
      case 'checkpoints:update':
        return this.updateCheckpoint(payload.id, payload.patch)
      case 'checkpoints:delete':
        this.deleteCheckpoint(payload.id)
        return undefined
      case 'data:getFullState':
        return this.getFullState()
      default:
        throw new Error(`Unknown action: ${action}`)
    }
  }
}

export const boardStore = new BoardStore()
