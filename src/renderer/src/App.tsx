import { useEffect } from 'react'
import { Header } from './components/shell/Header'
import { Sidebar } from './components/shell/Sidebar'
import { MainBody } from './components/shell/MainBody'
import { NotificationPanel } from './components/notifications/NotificationPanel'
import { useBoardStore, subscribeToDataChanges } from './state/boardStore'
import { useUiStore } from './state/uiStore'
import { useDeleteSelectionShortcut } from './hooks/useDeleteSelectionShortcut'
import styles from './App.module.css'

export function App(): JSX.Element {
  const loaded = useBoardStore((s) => s.loaded)
  const load = useBoardStore((s) => s.load)
  const sections = useBoardStore((s) => s.sections)
  const openTab = useUiStore((s) => s.openTab)
  const pruneTabs = useUiStore((s) => s.pruneTabs)
  const activePanel = useUiStore((s) => s.activePanel)
  const closePanel = useUiStore((s) => s.closePanel)

  useDeleteSelectionShortcut()

  useEffect(() => {
    void load()
    subscribeToDataChanges()
  }, [load])

  useEffect(() => {
    if (!loaded) return
    const home = sections.find((s) => s.isHome)
    if (home) openTab(home.id)
  }, [loaded, sections, openTab])

  // Close any open tab whose section no longer exists (e.g. its canvas link
  // pill was deleted, cascading into the Section itself being removed).
  useEffect(() => {
    if (!loaded) return
    pruneTabs(new Set(sections.map((s) => s.id)))
  }, [loaded, sections, pruneTabs])

  if (!loaded) {
    return <div className={styles.loading}>Loading LifeBoard…</div>
  }

  return (
    <div className={styles.app}>
      <Header />
      <div className={styles.body}>
        <Sidebar />
        <MainBody />
      </div>
      {activePanel === 'notifications' && (
        <>
          <div className={styles.panelBackdrop} onClick={closePanel} />
          <NotificationPanel />
        </>
      )}
    </div>
  )
}
