import { useEffect } from 'react'
import { Header } from './components/shell/Header'
import { Sidebar } from './components/shell/Sidebar'
import { MainBody } from './components/shell/MainBody'
import { useBoardStore, subscribeToDataChanges } from './state/boardStore'
import { useUiStore } from './state/uiStore'
import styles from './App.module.css'

export function App(): JSX.Element {
  const loaded = useBoardStore((s) => s.loaded)
  const load = useBoardStore((s) => s.load)
  const sections = useBoardStore((s) => s.sections)
  const openTab = useUiStore((s) => s.openTab)

  useEffect(() => {
    void load()
    subscribeToDataChanges()
  }, [load])

  useEffect(() => {
    if (!loaded) return
    const home = sections.find((s) => s.isHome)
    if (home) openTab(home.id)
  }, [loaded, sections, openTab])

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
    </div>
  )
}
