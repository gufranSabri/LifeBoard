import { LayoutGrid } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import { TabBar } from './TabBar'
import { CanvasView } from '../canvas/CanvasView'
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
                <CanvasView sectionId={tabId} isActive={isActive} />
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
      <p>Open a section from the sidebar to get started</p>
    </div>
  )
}
