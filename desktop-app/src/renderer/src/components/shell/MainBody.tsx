import { LayoutGrid } from 'lucide-react'
import { useUiStore, CALENDAR_TAB_ID, DASHBOARD_TAB_ID, TIMELINE_TAB_ID } from '@renderer/state/uiStore'
import { TabBar } from './TabBar'
import { CanvasView } from '../canvas/CanvasView'
import { CalendarView } from '../calendar/CalendarView'
import { DashboardView } from '../dashboard/DashboardView'
import { TimelineBoardView } from '../timeline/TimelineBoardView'
import styles from './MainBody.module.css'

export function MainBody(): JSX.Element {
  const openTabs = useUiStore((s) => s.openTabs)
  const activeTabId = useUiStore((s) => s.activeTabId)

  return (
    <div className={styles.mainBody}>
      <TabBar />
      <div className={styles.canvasArea}>
        {openTabs.length === 0 ? (
          <EmptyState />
        ) : (
          openTabs.map((tabId) => {
            const isActive = tabId === activeTabId
            return (
              <div
                key={tabId}
                className={styles.canvasSlot}
                style={{ display: isActive ? 'block' : 'none' }}
              >
                {tabId === DASHBOARD_TAB_ID ? (
                  <DashboardView />
                ) : tabId === CALENDAR_TAB_ID ? (
                  <CalendarView />
                ) : tabId === TIMELINE_TAB_ID ? (
                  <TimelineBoardView />
                ) : (
                  <CanvasView boardId={tabId} isActive={isActive} />
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function EmptyState(): JSX.Element {
  return (
    <div className={styles.emptyState}>
      <LayoutGrid size={36} strokeWidth={1.5} />
      <p>Open a board from the sidebar to get started</p>
    </div>
  )
}
