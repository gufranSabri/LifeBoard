// Ordered pure-function migrations, applied sequentially to raw JSON before
// zod validation. Each migration bumps schemaVersion by exactly 1.
// Add 002_xxx, 003_xxx etc. here as the schema evolves.
export type Migration = (doc: any) => any

export const BOARD_MIGRATIONS: Migration[] = []
export const SETTINGS_MIGRATIONS: Migration[] = []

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
