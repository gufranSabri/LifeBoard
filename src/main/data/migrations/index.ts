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

// Index N migrates a v(N) document to v(N+1), so index 0 is unused here:
// there has never been a v0 board on disk (the first schema shipped as v1).
const noop: Migration = (doc) => doc

export const BOARD_MIGRATIONS: Migration[] = [noop, renameHomeToHomeBoard]

// Settings share CURRENT_SCHEMA_VERSION with the board, so the v1→v2 bump
// applies here too — but nothing about settings changed structurally
// (`userName` is a new field with a zod default, which needs no migration).
export const SETTINGS_MIGRATIONS: Migration[] = [noop, noop]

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
