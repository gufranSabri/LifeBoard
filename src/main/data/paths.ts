import { app } from 'electron'
import path from 'node:path'

export function getDataDir(): string {
  return path.join(app.getPath('userData'), 'LifeBoard')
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
