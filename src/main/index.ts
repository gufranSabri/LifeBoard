import { app, BrowserWindow } from 'electron'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createMainWindow } from './windows/createMainWindow'
import { registerIpcHandlers } from './ipc/registerIpcHandlers'
import { boardStore } from './data/store'

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.lifeboard.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()

  // Roll repeating to-do deadlines forward BEFORE the first window loads, so
  // the renderer's initial fetch already sees today's state rather than
  // flashing yesterday's checked items and correcting a moment later.
  boardStore.rollRepeatingTodos()

  createMainWindow()

  // Re-check periodically so an app left running across midnight rolls over
  // without a restart. A minute's granularity is plenty for a date change,
  // and the call is a cheap no-op on every tick that isn't a new day.
  const rolloverTimer = setInterval(() => boardStore.rollRepeatingTodos(), 60_000)
  app.on('will-quit', () => clearInterval(rolloverTimer))

  // setInterval doesn't fire reliably across sleep, so also check whenever a
  // window regains focus — the moment a returning user would see stale state.
  app.on('browser-window-focus', () => boardStore.rollRepeatingTodos())

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  // Closing the last window isn't a quit on macOS, but it IS the moment the
  // user stops interacting — persist now rather than holding edits in a
  // debounce buffer until an eventual quit that may never come cleanly.
  boardStore.flushAll()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  boardStore.flushAll()
})

// Backstops for the exits that skip `before-quit`: a logout/restart initiated
// by macOS, and an unexpected crash in the main process. Without these, up to
// one debounce window (300ms) of edits could be lost.
app.on('will-quit', () => {
  boardStore.flushAll()
})

process.on('exit', () => {
  boardStore.flushAll()
})

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    boardStore.flushAll()
    app.quit()
  })
}

process.on('uncaughtException', (err) => {
  console.error('[main] uncaught exception — flushing board before exit', err)
  boardStore.flushAll()
})
