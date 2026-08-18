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
  type Section,
  type Item,
  type ItemType,
  type Connector,
  type ConnectorStyle,
  type TodoNode,
  type ManifestoEntry
} from './schema'
import { getBoardFilePath, getBoardBackupFilePath, getSettingsFilePath, getDataDir } from './paths'
import { runMigrations, BOARD_MIGRATIONS, SETTINGS_MIGRATIONS } from './migrations/index'
import { rollRepeatingDeadlines, todayKey } from './todoRepeat'

const WRITE_DEBOUNCE_MS = 300

type ChangeListener = (event: {
  scope: 'section' | 'item' | 'connector'
  id: string
  sectionId: string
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

  // ---- repeating deadlines ----

  // Advances every repeating to-do deadline that has fallen into a past
  // period, clearing `done` so the task reappears outstanding. Returns the
  // ids of the sections whose items changed (empty when nothing was due),
  // so callers can emit change events only where needed.
  //
  // Runs on demand rather than on a timer at the moment of rollover: the app
  // may well be closed at midnight, so correctness has to come from
  // comparing dates whenever we look, not from firing at the right instant.
  rollRepeatingTodos(now: Date = new Date()): string[] {
    const today = todayKey(now)
    const touchedSections = new Set<string>()
    let anyChanged = false

    this.board.items = this.board.items.map((item) => {
      if (item.type !== 'todo') return item
      const { nodes, changed } = rollRepeatingDeadlines(item.children, today)
      if (!changed) return item
      anyChanged = true
      touchedSections.add(item.sectionId)
      return { ...item, children: nodes, updatedAt: new Date().toISOString() }
    })

    if (anyChanged) {
      this.scheduleBoardWrite()
      // Renderers refetch full state on any change event, so one emit per
      // affected section is enough to refresh the canvas, calendar and
      // alerts panel together.
      for (const sectionId of touchedSections) {
        this.emit({ scope: 'item', id: sectionId, sectionId })
      }
    }
    return [...touchedSections]
  }

  // ---- reads ----

  getFullState(): {
    sections: Section[]
    items: Item[]
    connectors: Connector[]
    settings: Settings
  } {
    return {
      sections: this.board.sections,
      items: this.board.items,
      connectors: this.board.connectors,
      settings: this.settings
    }
  }

  listSections(): Section[] {
    return [...this.board.sections].sort((a, b) => a.order - b.order)
  }

  getSettings(): Settings {
    return this.settings
  }

  // ---- section mutations ----

  createSection(name: string): Section {
    const maxOrder = this.board.sections.reduce((m, s) => Math.max(m, s.order), -1)
    const section: Section = {
      id: nanoid(10),
      name,
      isHome: false,
      createdAt: new Date().toISOString(),
      order: maxOrder + 1
    }
    this.board.sections.push(section)
    this.scheduleBoardWrite()
    this.emit({ scope: 'section', id: section.id, sectionId: section.id })
    return section
  }

  renameSection(id: string, name: string): void {
    const section = this.board.sections.find((s) => s.id === id)
    if (!section) throw new Error(`Section not found: ${id}`)
    section.name = name
    this.scheduleBoardWrite()
    this.emit({ scope: 'section', id, sectionId: id })
  }

  deleteSection(id: string): void {
    const section = this.board.sections.find((s) => s.id === id)
    if (section?.isHome) throw new Error('Cannot delete the Home section')
    const itemIds = new Set(this.board.items.filter((i) => i.sectionId === id).map((i) => i.id))
    this.board.items = this.board.items.filter((i) => i.sectionId !== id)
    this.board.connectors = this.board.connectors.filter(
      (c) => !itemIds.has(c.fromItemId) && !itemIds.has(c.toItemId) && c.sectionId !== id
    )
    this.board.sections = this.board.sections.filter((s) => s.id !== id)
    // Any section-link pill elsewhere pointing at this now-deleted section
    // would be a dangling link — remove those pills too.
    this.board.items = this.board.items.filter(
      (i) => !(i.type === 'section' && i.linkedSectionId === id)
    )
    this.scheduleBoardWrite()
    this.emit({ scope: 'section', id, sectionId: id })
  }

  // ---- item mutations ----

  // Next free sidebar-list slot at the top level of a section, so a newly
  // created item lands at the end of the list rather than colliding with an
  // existing item's order.
  private nextListOrder(sectionId: string): number {
    const siblings = this.board.items.filter((i) => i.sectionId === sectionId && !i.parentId)
    return siblings.reduce((max, i) => Math.max(max, i.listOrder + 1), 0)
  }

  createItem(input: {
    sectionId: string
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
      section: { w: 140, h: 34 },
      todo: { w: 280, h: 120 }
    }
    const dims = defaultsByType[input.type]
    const base = {
      id: nanoid(10),
      sectionId: input.sectionId,
      x: input.x ?? 40,
      y: input.y ?? 40,
      w: input.w ?? dims.w,
      h: input.h ?? dims.h,
      zIndex: 0,
      // New items start ungrouped, at the end of the section's sidebar list.
      parentId: null,
      listOrder: this.nextListOrder(input.sectionId),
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
      case 'section': {
        const name = (input.name as string) ?? 'New Section'
        const linkedSectionId =
          (input.linkedSectionId as string | undefined) ?? this.createSection(name).id
        item = {
          ...base,
          type: 'section',
          linkedSectionId,
          activityStatus: (input.activityStatus as 'red' | 'yellow' | 'green') ?? 'green'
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
    this.emit({ scope: 'item', id: item.id, sectionId: item.sectionId })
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
    this.emit({ scope: 'item', id, sectionId: updated.sectionId })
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

    // A section-link pill's lifecycle IS its Section's lifecycle — deleting
    // the pill must also delete the underlying Section record (and that
    // section's own items/connectors/dangling pills elsewhere), otherwise
    // the Section keeps existing forever with no pill pointing at it. This
    // also removes the pill item itself via deleteSection's dangling-link
    // cleanup, so no separate item removal is needed in this branch.
    if (item.type === 'section') {
      this.deleteSection(item.linkedSectionId)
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
    this.emit({ scope: 'item', id, sectionId: item.sectionId })
  }

  // ---- connector mutations ----

  createConnector(input: {
    sectionId: string
    fromItemId: string
    toItemId: string
    style?: ConnectorStyle
  }): Connector {
    const connector: Connector = {
      id: nanoid(10),
      sectionId: input.sectionId,
      fromItemId: input.fromItemId,
      toItemId: input.toItemId,
      style: input.style ?? 'straight'
    }
    this.board.connectors.push(connector)
    this.scheduleBoardWrite()
    this.emit({ scope: 'connector', id: connector.id, sectionId: connector.sectionId })
    return connector
  }

  deleteConnector(id: string): void {
    const connector = this.board.connectors.find((c) => c.id === id)
    if (!connector) return
    this.board.connectors = this.board.connectors.filter((c) => c.id !== id)
    this.scheduleBoardWrite()
    this.emit({ scope: 'connector', id, sectionId: connector.sectionId })
  }

  // Bulk-replaces every item and connector belonging to a section with the
  // given lists — the primitive undo/redo is built on (restoring a prior
  // snapshot wholesale rather than inverting each mutation individually).
  replaceSectionItems(sectionId: string, items: Item[], connectors: Connector[]): void {
    this.board.items = [
      ...this.board.items.filter((i) => i.sectionId !== sectionId),
      ...items
    ]
    this.board.connectors = [
      ...this.board.connectors.filter((c) => c.sectionId !== sectionId),
      ...connectors
    ]
    this.scheduleBoardWrite()
    this.emit({ scope: 'item', id: sectionId, sectionId })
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
      case 'sections:create':
        return this.createSection(payload.name)
      case 'sections:rename':
        this.renameSection(payload.id, payload.name)
        return undefined
      case 'sections:delete':
        this.deleteSection(payload.id)
        return undefined
      case 'sections:list':
        return this.listSections()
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
      case 'items:replaceSectionItems':
        this.replaceSectionItems(payload.sectionId, payload.items, payload.connectors)
        return undefined
      case 'data:getFullState':
        return this.getFullState()
      default:
        throw new Error(`Unknown action: ${action}`)
    }
  }
}

export const boardStore = new BoardStore()
