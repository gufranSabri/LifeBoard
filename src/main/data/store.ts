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
  type Section
} from './schema'
import { getBoardFilePath, getBoardBackupFilePath, getSettingsFilePath, getDataDir } from './paths'
import { runMigrations, BOARD_MIGRATIONS, SETTINGS_MIGRATIONS } from './migrations/index'

const WRITE_DEBOUNCE_MS = 300

type ChangeListener = (event: { scope: 'section'; id: string; sectionId: string }) => void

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

  // ---- reads ----

  getFullState(): { sections: Section[]; settings: Settings } {
    return {
      sections: this.board.sections,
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
    this.board.sections = this.board.sections.filter((s) => s.id !== id)
    this.scheduleBoardWrite()
    this.emit({ scope: 'section', id, sectionId: id })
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
      case 'data:getFullState':
        return this.getFullState()
      default:
        throw new Error(`Unknown action: ${action}`)
    }
  }
}

export const boardStore = new BoardStore()
