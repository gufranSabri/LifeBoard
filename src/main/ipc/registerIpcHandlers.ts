import { BrowserWindow, ipcMain } from 'electron'
import { boardStore } from '../data/store'

// Tracks the webContents id currently inside an IPC-invoked mutation, so the
// data:changed broadcast can skip echoing the change back to its own
// originator (the renderer already applied it optimistically from the
// invoke's return value) while still notifying every other window and any
// future MCP-tool-driven change (which has no originating webContents).
let currentMutatingSenderId: number | null = null

function handle(channel: string, fn: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    currentMutatingSenderId = event.sender.id
    try {
      return fn(event, ...args)
    } finally {
      currentMutatingSenderId = null
    }
  })
}

export function registerIpcHandlers(): void {
  boardStore.onChange((event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.webContents.id === currentMutatingSenderId) continue
      window.webContents.send('lifeboard:data:changed', event)
    }
  })

  handle('lifeboard:data:getFullState', () => boardStore.getFullState())

  handle('lifeboard:sections:create', (_e, name: string) => boardStore.createSection(name))
  handle('lifeboard:sections:rename', (_e, id: string, name: string) => boardStore.renameSection(id, name))
  handle('lifeboard:sections:delete', (_e, id: string) => boardStore.deleteSection(id))
  handle('lifeboard:sections:list', () => boardStore.listSections())

  handle('lifeboard:settings:get', () => boardStore.getSettings())
  handle('lifeboard:settings:update', (_e, patch) => boardStore.updateSettings(patch))
}
