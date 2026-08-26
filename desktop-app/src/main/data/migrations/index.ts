// Ordered pure-function migrations, applied sequentially to raw JSON before
// zod validation. Each migration bumps schemaVersion by exactly 1.
// Add 002_xxx, 003_xxx etc. here as the schema evolves.
export type Migration = (doc: any) => any

// 002: the home section was renamed "Home" → "HomeBoard". Renames only the
// section still carrying the old default name, so a board where the user
// deliberately renamed it keeps their name.
const renameHomeToHomeBoard: Migration = (doc) => ({
  ...doc,
  sections: Array.isArray(doc?.sections)
    ? doc.sections.map((s: any) => (s?.isHome && s?.name === 'Home' ? { ...s, name: 'HomeBoard' } : s))
    : doc?.sections
})

// 003: "Section" was renamed to "Board" throughout, including the persisted
// field names. Renames, in place:
//   sections[]            → boards[]
//   <item>.sectionId      → boardId          (also on connectors)
//   <item>.linkedSectionId→ linkedBoardId
//   <item>.type 'section' → 'board'
//
// Each field is only written when the old key is actually present, and the
// old key is deleted afterwards, so running this on an already-migrated
// document is a no-op rather than clobbering good data with undefined.
const renameSectionToBoard: Migration = (doc) => {
  const renameKey = (obj: any, from: string, to: string): any => {
    if (!obj || typeof obj !== 'object' || !(from in obj)) return obj
    const { [from]: value, ...rest } = obj
    return { ...rest, [to]: value }
  }

  const migrateItem = (item: any): any => {
    if (!item || typeof item !== 'object') return item
    let next = renameKey(item, 'sectionId', 'boardId')
    next = renameKey(next, 'linkedSectionId', 'linkedBoardId')
    if (next.type === 'section') next = { ...next, type: 'board' }
    return next
  }

  const next: any = { ...doc }
  if (Array.isArray(doc?.sections)) {
    next.boards = doc.sections
    delete next.sections
  }
  if (Array.isArray(doc?.items)) next.items = doc.items.map(migrateItem)
  if (Array.isArray(doc?.connectors)) {
    next.connectors = doc.connectors.map((c: any) => renameKey(c, 'sectionId', 'boardId'))
  }
  return next
}

// 004: a timeline checkpoint's single optional `linkedTodo` object became a
// `linkedTodos` array, so a checkpoint can reference more than one to-do.
// `null`/absent → `[]`; a present link → a one-element array preserving it.
const linkedTodoToArray: Migration = (doc) => {
  if (!Array.isArray(doc?.timelines)) return doc
  return {
    ...doc,
    timelines: doc.timelines.map((t: any) => {
      if (!Array.isArray(t?.checkpoints)) return t
      return {
        ...t,
        checkpoints: t.checkpoints.map((c: any) => {
          if (!c || typeof c !== 'object' || !('linkedTodo' in c)) return c
          const { linkedTodo, ...rest } = c
          return { ...rest, linkedTodos: linkedTodo ? [linkedTodo] : [] }
        })
      }
    })
  }
}

// Index N migrates a v(N) document to v(N+1), so index 0 is unused here:
// there has never been a v0 board on disk (the first schema shipped as v1).
const noop: Migration = (doc) => doc

export const BOARD_MIGRATIONS: Migration[] = [
  noop,
  renameHomeToHomeBoard,
  renameSectionToBoard,
  linkedTodoToArray
]

// Settings share CURRENT_SCHEMA_VERSION with the board, so its version bumps
// apply here too — but nothing about settings changed structurally in either
// (`userName` is a new field with a zod default, which needs no migration).
export const SETTINGS_MIGRATIONS: Migration[] = [noop, noop, noop, noop]

export function runMigrations(doc: any, migrations: Migration[], targetVersion: number): any {
  let current = doc
  let version = typeof current?.schemaVersion === 'number' ? current.schemaVersion : 0
  while (version < targetVersion) {
    const migrate = migrations[version]
    if (!migrate) break
    current = migrate(current)
    version += 1
    current.schemaVersion = version
  }
  return current
}
