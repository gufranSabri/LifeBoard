import { X } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import { useBoardStore } from '@renderer/state/boardStore'
import styles from './TabBar.module.css'

export function TabBar(): JSX.Element {
  const openTabs = useUiStore((s) => s.openTabs)
  const activeTabId = useUiStore((s) => s.activeTabId)
  const setActiveTab = useUiStore((s) => s.setActiveTab)
  const closeTab = useUiStore((s) => s.closeTab)
  const sections = useBoardStore((s) => s.sections)

  if (openTabs.length === 0) {
    return <div className={styles.tabBarEmpty} />
  }

  return (
    <div className={styles.tabBar}>
      {openTabs.map((tabId) => {
        const isActive = tabId === activeTabId
        const section = sections.find((s) => s.id === tabId)
        return (
          <div
            key={tabId}
            className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
            onClick={() => setActiveTab(tabId)}
          >
            <span className={styles.tabLabel}>{section?.name ?? tabId}</span>
            <button
              className={styles.closeButton}
              onClick={(e) => {
                e.stopPropagation()
                closeTab(tabId)
              }}
              aria-label="Close tab"
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
