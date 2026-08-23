import { app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Where LifeBoard's documents live.
//
// This is deliberately NOT derived from `app.getPath('userData')`. That path
// is built from the app's name, which is "lifeboard" (package.json `name`)
// when running via `electron-vite dev` but "LifeBoard" (electron-builder
// `productName`) once packaged — so the dev app and the installed app would
// read two different boards, and shipping a build would look like total data
// loss. It would also move again on any future rename.
//
// Pinning to a fixed, human-meaningful directory instead means the board
// survives renames, version bumps, dev-vs-packaged, and reinstalls. The only
// thing that can move it is the LIFEBOARD_DATA_DIR override below.
// Note the "Data" suffix: macOS filesystems are case-INSENSITIVE, so a bare
// "LifeBoard" would resolve to the very same directory Electron already uses
// for the dev app's Chromium profile ("lifeboard"), mixing cache files and
// cookies in with the board documents. The suffix guarantees a directory
// that is ours alone, under every app name spelling.
const APP_SUPPORT_DIR_NAME = 'LifeBoardData'

function defaultDataDir(): string {
  // ~/Library/Application Support/LifeBoardData on macOS. On other platforms
  // fall back to Electron's per-user app-data root, which is the equivalent
  // convention there (%APPDATA% / ~/.config).
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', APP_SUPPORT_DIR_NAME)
  }
  // `app.getPath('appData')` is the OS-level roaming dir, NOT the
  // name-derived userData dir, so appending our own constant keeps the same
  // rename-proof property.
  return path.join(app.getPath('appData'), APP_SUPPORT_DIR_NAME)
}

// Resolved once at module load. `boardStore` is constructed at import time
// (before app.whenReady), so this must not depend on any Electron state that
// is only valid after ready.
let cachedDataDir: string | null = null

export function getDataDir(): string {
  if (cachedDataDir) return cachedDataDir

  // Escape hatch: point at a scratch board for testing/dev without touching
  // the real one, e.g. LIFEBOARD_DATA_DIR=/tmp/lb npm run dev
  const override = process.env.LIFEBOARD_DATA_DIR
  cachedDataDir = override ? path.resolve(override) : defaultDataDir()

  try {
    fs.mkdirSync(cachedDataDir, { recursive: true })
  } catch {
    // The store's own writes surface any real permission problem.
  }

  if (!override) adoptLegacyDataIfPresent(cachedDataDir)
  return cachedDataDir
}

// One-time rescue of boards written by earlier builds, which stored data
// under the name-derived userData path. Copies (never moves) and only when
// the new location has no board yet, so it can't overwrite newer data and
// the old copy stays as a safety net.
function adoptLegacyDataIfPresent(dataDir: string): void {
  if (fs.existsSync(path.join(dataDir, 'board.json'))) return

  // Pre-pinning layout: <userData>/LifeBoard, where userData came from the
  // app name — "lifeboard" in dev, "LifeBoard" when packaged. Wrapped
  // because getPath throws if Electron isn't initialized far enough.
  let legacyDirs: string[] = []
  try {
    legacyDirs = [
      path.join(app.getPath('userData'), 'LifeBoard'),
      path.join(app.getPath('appData'), 'lifeboard', 'LifeBoard'),
      path.join(app.getPath('appData'), 'LifeBoard', 'LifeBoard')
    ]
  } catch {
    return
  }

  for (const legacyDir of legacyDirs) {
    const legacyBoard = path.join(legacyDir, 'board.json')
    try {
      if (!fs.existsSync(legacyBoard)) continue
      for (const file of ['board.json', 'board.json.bak', 'settings.json']) {
        const from = path.join(legacyDir, file)
        const to = path.join(dataDir, file)
        if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to)
      }
      console.log(`[paths] adopted existing LifeBoard data from ${legacyDir}`)
      return
    } catch (err) {
      console.error(`[paths] could not adopt legacy data from ${legacyDir}`, err)
    }
  }
}

export function getBoardFilePath(): string {
  return path.join(getDataDir(), 'board.json')
}

export function getBoardBackupFilePath(): string {
  return path.join(getDataDir(), 'board.json.bak')
}

export function getSettingsFilePath(): string {
  return path.join(getDataDir(), 'settings.json')
}

export function getLogsDir(): string {
  return path.join(getDataDir(), 'logs')
}
