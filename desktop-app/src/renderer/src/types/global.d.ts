import type { ElectronAPI } from '@electron-toolkit/preload'
import type { LifeboardApi } from '../../../preload/api'

declare global {
  interface Window {
    electron: ElectronAPI
    lifeboard: LifeboardApi
  }
}
