import {
  ChevronsLeft,
  ChevronsRight,
  ChevronsDownUp,
  GitBranch,
  Home,
  LayoutDashboard,
  LayoutGrid
} from 'lucide-react'
import { useUiStore, DASHBOARD_TAB_ID, TIMELINE_TAB_ID } from '@renderer/state/uiStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { CanvasElementList } from './CanvasElementList'
import styles from './Sidebar.module.css'

// Home navigation, plus a "Canvas" board listing every element on the
// CURRENTLY ACTIVE tab's canvas (updates as tabs switch) — replaces the old
// "Boards" list. Boards themselves are created only via the canvas's
// Board tool and navigated to by clicking their canvas pill or a
// "board" entry in this same Canvas list; there is no board list here
// anymore.
export function Sidebar(): JSX.Element {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const openTab = useUiStore((s) => s.openTab)
  const activeTabId = useUiStore((s) => s.activeTabId)
  const collapseAllElements = useUiStore((s) => s.collapseAllElements)

  const boards = useBoardStore((s) => s.boards)
  const home = boards.find((s) => s.isHome)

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

      <nav className={styles.nav}>
        <button
          className={`${styles.navItem} ${
            activeTabId === DASHBOARD_TAB_ID ? styles.navItemActive : ''
          }`}
          onClick={() => openTab(DASHBOARD_TAB_ID)}
        >
          <LayoutDashboard size={15} />
          <span>Dashboard</span>
        </button>
        {home && (
          <button
            className={`${styles.navItem} ${activeTabId === home.id ? styles.navItemActive : ''}`}
            onClick={() => openTab(home.id)}
          >
            <Home size={15} />
            <span>{home.name}</span>
          </button>
        )}
        <button
          className={`${styles.navItem} ${
            activeTabId === TIMELINE_TAB_ID ? styles.navItemActive : ''
          }`}
          onClick={() => openTab(TIMELINE_TAB_ID)}
        >
          <GitBranch size={15} />
          <span>TimelineBoard</span>
        </button>
      </nav>

      <div className={styles.group}>
        <div className={styles.groupHeader}>
          <div className={styles.groupLabel}>
            <LayoutGrid size={13} />
            <span>Canvas</span>
          </div>
          <button
            className={styles.groupAction}
            onClick={collapseAllElements}
            aria-label="Collapse all groups"
            title="Collapse all groups"
          >
            <ChevronsDownUp size={14} />
          </button>
        </div>
        {activeTabId ? (
          <CanvasElementList boardId={activeTabId} />
        ) : (
          <div className={styles.emptyBoards}>Open a tab to see its elements</div>
        )}
      </div>
    </aside>
  )
}
