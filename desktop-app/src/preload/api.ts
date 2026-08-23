import { ipcRenderer } from 'electron'

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args)
}

function on(channel: string, callback: (...args: any[]) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, ...args: any[]): void => callback(...args)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

export const lifeboardApi = {
  data: {
    getFullState: () => invoke<any>('lifeboard:data:getFullState')
  },
  boards: {
    create: (name: string) => invoke<any>('lifeboard:boards:create', name),
    rename: (id: string, name: string) => invoke<void>('lifeboard:boards:rename', id, name),
    delete: (id: string) => invoke<void>('lifeboard:boards:delete', id),
    list: () => invoke<any[]>('lifeboard:boards:list')
  },
  items: {
    create: (input: Record<string, unknown>) => invoke<any>('lifeboard:items:create', input),
    update: (id: string, patch: Record<string, unknown>) =>
      invoke<any>('lifeboard:items:update', id, patch),
    move: (id: string, x: number, y: number) => invoke<any>('lifeboard:items:move', id, x, y),
    resize: (id: string, x: number, y: number, w: number, h: number) =>
      invoke<any>('lifeboard:items:resize', id, x, y, w, h),
    delete: (id: string) => invoke<void>('lifeboard:items:delete', id),
    replaceBoardItems: (boardId: string, items: unknown[], connectors: unknown[]) =>
      invoke<void>('lifeboard:items:replaceBoardItems', boardId, items, connectors)
  },
  connectors: {
    create: (input: Record<string, unknown>) => invoke<any>('lifeboard:connectors:create', input),
    delete: (id: string) => invoke<void>('lifeboard:connectors:delete', id)
  },
  timelines: {
    list: () => invoke<any[]>('lifeboard:timelines:list'),
    create: (name: string, boardId: string) =>
      invoke<any>('lifeboard:timelines:create', name, boardId),
    rename: (id: string, name: string) => invoke<void>('lifeboard:timelines:rename', id, name),
    delete: (id: string) => invoke<void>('lifeboard:timelines:delete', id)
  },
  checkpoints: {
    create: (input: Record<string, unknown>) => invoke<any>('lifeboard:checkpoints:create', input),
    update: (id: string, patch: Record<string, unknown>) =>
      invoke<any>('lifeboard:checkpoints:update', id, patch),
    delete: (id: string) => invoke<void>('lifeboard:checkpoints:delete', id)
  },
  manifesto: {
    list: () => invoke<any[]>('lifeboard:manifesto:list'),
    create: (input: { time?: string; text?: string }) =>
      invoke<any>('lifeboard:manifesto:create', input),
    update: (id: string, patch: { time?: string; text?: string }) =>
      invoke<any>('lifeboard:manifesto:update', id, patch),
    delete: (id: string) => invoke<void>('lifeboard:manifesto:delete', id),
    reorder: (orderedIds: string[]) => invoke<any[]>('lifeboard:manifesto:reorder', orderedIds)
  },
  todoOrder: {
    get: () => invoke<string[]>('lifeboard:todoOrder:get'),
    set: (orderedIds: string[]) => invoke<string[]>('lifeboard:todoOrder:set', orderedIds)
  },
  settings: {
    get: () => invoke<any>('lifeboard:settings:get'),
    update: (patch: Record<string, unknown>) => invoke<any>('lifeboard:settings:update', patch)
  },
  deadlines: {
    aggregate: () => invoke<any[]>('lifeboard:deadlines:aggregate')
  },
  events: {
    onDataChanged: (
      cb: (event: {
        scope: 'board' | 'item' | 'connector' | 'timeline'
        id: string
        boardId: string
      }) => void
    ) => on('lifeboard:data:changed', cb)
  }
}

export type LifeboardApi = typeof lifeboardApi
