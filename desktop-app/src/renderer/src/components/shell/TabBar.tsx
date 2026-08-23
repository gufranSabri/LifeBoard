import { X, Calendar, GitBranch, LayoutDashboard } from 'lucide-react'
import { useUiStore, CALENDAR_TAB_ID, DASHBOARD_TAB_ID, TIMELINE_TAB_ID } from '@renderer/state/uiStore'
import { useBoardStore } from '@renderer/state/boardStore'
import styles from './TabBar.module.css'

export function TabBar(): JSX.Element {
  const openTabs = useUiStore((s) => s.openTabs)
  const activeTabId = useUiStore((s) => s.activeTabId)
  const setActiveTab = useUiStore((s) => s.setActiveTab)
  const closeTab = useUiStore((s) => s.closeTab)
  const boards = useBoardStore((s) => s.boards)

  if (openTabs.length === 0) {
    return <div className={styles.tabBarEmpty} />
  }

  return (
    <div className={styles.tabBar}>
      {openTabs.map((tabId) => {
        const isActive = tabId === activeTabId
        const isCalendar = tabId === CALENDAR_TAB_ID
        const isDashboard = tabId === DASHBOARD_TAB_ID
        const isTimeline = tabId === TIMELINE_TAB_ID
        const board = boards.find((s) => s.id === tabId)
        const label = isCalendar
          ? 'Calendar'
          : isDashboard
            ? 'Dashboard'
            : isTimeline
              ? 'TimelineBoard'
              : (board?.name ?? tabId)
        return (
          <div
            key={tabId}
            className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
            onClick={() => setActiveTab(tabId)}
          >
            {isCalendar && <Calendar size={12} className={styles.tabIcon} />}
            {isDashboard && <LayoutDashboard size={12} className={styles.tabIcon} />}
            {isTimeline && <GitBranch size={12} className={styles.tabIcon} />}
            <span className={styles.tabLabel}>{label}</span>
            <button
              className={styles.closeButton}
              onClick={(e) => {
                e.stopPropagation()
                closeTab(tabId)
              }}
              aria-label="Close tab"
            >
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
