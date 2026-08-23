import { BrowserWindow, ipcMain } from 'electron'
import { boardStore } from '../data/store'
import { aggregateDeadlines } from '../data/deadlineAggregator'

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

  handle('lifeboard:boards:create', (_e, name: string) => boardStore.createBoard(name))
  handle('lifeboard:boards:rename', (_e, id: string, name: string) => boardStore.renameBoard(id, name))
  handle('lifeboard:boards:delete', (_e, id: string) => boardStore.deleteBoard(id))
  handle('lifeboard:boards:list', () => boardStore.listBoards())

  handle('lifeboard:items:create', (_e, input) => boardStore.createItem(input))
  handle('lifeboard:items:update', (_e, id: string, patch: Record<string, unknown>) =>
    boardStore.updateItem(id, patch)
  )
  handle('lifeboard:items:move', (_e, id: string, x: number, y: number) => boardStore.moveItem(id, x, y))
  handle('lifeboard:items:resize', (_e, id: string, x: number, y: number, w: number, h: number) =>
    boardStore.resizeItem(id, x, y, w, h)
  )
  handle('lifeboard:items:delete', (_e, id: string) => boardStore.deleteItem(id))

  handle('lifeboard:connectors:create', (_e, input) => boardStore.createConnector(input))
  handle('lifeboard:connectors:delete', (_e, id: string) => boardStore.deleteConnector(id))

  handle(
    'lifeboard:items:replaceBoardItems',
    (_e, boardId: string, items: unknown[], connectors: unknown[]) =>
      boardStore.replaceBoardItems(boardId, items as any, connectors as any)
  )

  handle('lifeboard:timelines:list', () => boardStore.listTimelines())
  handle('lifeboard:timelines:create', (_e, name: string, boardId: string) =>
    boardStore.createTimeline(name, boardId)
  )
  handle('lifeboard:timelines:rename', (_e, id: string, name: string) =>
    boardStore.renameTimeline(id, name)
  )
  handle('lifeboard:timelines:delete', (_e, id: string) => boardStore.deleteTimeline(id))

  handle('lifeboard:checkpoints:create', (_e, input) => boardStore.createCheckpoint(input))
  handle('lifeboard:checkpoints:update', (_e, id: string, patch) =>
    boardStore.updateCheckpoint(id, patch)
  )
  handle('lifeboard:checkpoints:delete', (_e, id: string) => boardStore.deleteCheckpoint(id))

  handle('lifeboard:manifesto:list', () => boardStore.listManifesto())
  handle('lifeboard:manifesto:create', (_e, input) => boardStore.createManifestoEntry(input ?? {}))
  handle('lifeboard:manifesto:update', (_e, id: string, patch) =>
    boardStore.updateManifestoEntry(id, patch)
  )
  handle('lifeboard:manifesto:delete', (_e, id: string) => boardStore.deleteManifestoEntry(id))
  handle('lifeboard:manifesto:reorder', (_e, orderedIds: string[]) =>
    boardStore.reorderManifesto(orderedIds)
  )

  handle('lifeboard:todoOrder:get', () => boardStore.getTodoOrder())
  handle('lifeboard:todoOrder:set', (_e, orderedIds: string[]) =>
    boardStore.setTodoOrder(orderedIds)
  )

  handle('lifeboard:settings:get', () => boardStore.getSettings())
  handle('lifeboard:settings:update', (_e, patch) => boardStore.updateSettings(patch))

  handle('lifeboard:deadlines:aggregate', () => aggregateDeadlines())
}
