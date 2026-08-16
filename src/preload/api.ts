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
  sections: {
    create: (name: string) => invoke<any>('lifeboard:sections:create', name),
    rename: (id: string, name: string) => invoke<void>('lifeboard:sections:rename', id, name),
    delete: (id: string) => invoke<void>('lifeboard:sections:delete', id),
    list: () => invoke<any[]>('lifeboard:sections:list')
  },
  settings: {
    get: () => invoke<any>('lifeboard:settings:get'),
    update: (patch: Record<string, unknown>) => invoke<any>('lifeboard:settings:update', patch)
  },
  events: {
    onDataChanged: (cb: (event: { scope: 'section'; id: string; sectionId: string }) => void) =>
      on('lifeboard:data:changed', cb)
  }
}

export type LifeboardApi = typeof lifeboardApi
