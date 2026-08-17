import { ChevronsLeft, ChevronsRight, Home, LayoutGrid } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { CanvasElementList } from './CanvasElementList'
import styles from './Sidebar.module.css'

// Home navigation, plus a "Canvas" section listing every element on the
// CURRENTLY ACTIVE tab's canvas (updates as tabs switch) — replaces the old
// "Sections" list. Sections themselves are created only via the canvas's
// Section tool and navigated to by clicking their canvas pill or a
// "section" entry in this same Canvas list; there is no section list here
// anymore.
export function Sidebar(): JSX.Element {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const openTab = useUiStore((s) => s.openTab)
  const activeTabId = useUiStore((s) => s.activeTabId)

  const sections = useBoardStore((s) => s.sections)
  const home = sections.find((s) => s.isHome)

  if (!sidebarOpen) {
    return (
      <div className={styles.collapsedRail}>
        <button
          className={styles.railButton}
          onClick={toggleSidebar}
          aria-label="Expand sidebar"
          title="Expand sidebar"
        >
          <ChevronsRight size={16} />
        </button>
      </div>
    )
  }

  return (
    <aside className={styles.sidebar}>
      <div className={styles.sidebarHeader}>
        <span className={styles.sidebarTitle}>Workspace</span>
        <button
          className={styles.railButton}
          onClick={toggleSidebar}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
        >
          <ChevronsLeft size={16} />
        </button>
      </div>

      {home && (
        <nav className={styles.nav}>
          <button
            className={`${styles.navItem} ${activeTabId === home.id ? styles.navItemActive : ''}`}
            onClick={() => openTab(home.id)}
          >
            <Home size={15} />
            <span>{home.name}</span>
          </button>
        </nav>
      )}

      <div className={styles.sectionGroup}>
        <div className={styles.sectionGroupHeader}>
          <div className={styles.sectionGroupLabel}>
            <LayoutGrid size={13} />
            <span>Canvas</span>
          </div>
        </div>
        {activeTabId ? (
          <CanvasElementList sectionId={activeTabId} />
        ) : (
          <div className={styles.emptySections}>Open a tab to see its elements</div>
        )}
      </div>
    </aside>
  )
}
