import { contextBridge } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { lifeboardApi } from './api'

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('electron', electronAPI)
  contextBridge.exposeInMainWorld('lifeboard', lifeboardApi)
} else {
  // @ts-expect-error non-isolated fallback, dev-only safety net
  window.electron = electronAPI
  // @ts-expect-error non-isolated fallback, dev-only safety net
  window.lifeboard = lifeboardApi
}
