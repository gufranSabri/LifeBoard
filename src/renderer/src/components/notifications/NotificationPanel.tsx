import { useEffect } from 'react'
import { format, parseISO, isToday, compareAsc } from 'date-fns'
import { useBoardStore, type DeadlineRef } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './NotificationPanel.module.css'

// Dropdown panel anchored under the header's bell icon — shows ONLY what is
// due today, aggregated across every to-do item in every section. Clicking
// an entry jumps to that item.
//
// Overdue and future deadlines are deliberately not listed here: the panel
// answers "what needs attention today", and the Calendar tab remains the
// place to see the full timeline.
export function NotificationPanel(): JSX.Element {
  const deadlines = useBoardStore((s) => s.deadlines)
  const refreshDeadlines = useBoardStore((s) => s.refreshDeadlines)
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)
  const closePanel = useUiStore((s) => s.closePanel)

  useEffect(() => {
    void refreshDeadlines()
  }, [refreshDeadlines])

  const dueToday = deadlines
    .filter((d) => !d.done && isToday(parseISO(d.date)))
    .sort((a, b) => compareAsc(parseISO(a.date), parseISO(b.date)))

  function jumpTo(ref: DeadlineRef): void {
    openTab(ref.sectionId)
    requestFocusItem(ref.itemId)
    closePanel()
  }

  return (
    <div className={styles.panel}>
      <Section
        title="Due today"
        items={dueToday}
        onJump={jumpTo}
        emptyLabel="Nothing due today"
      />
    </div>
  )
}

function Section({
  title,
  items,
  onJump,
  emptyLabel
}: {
  title: string
  items: DeadlineRef[]
  onJump: (ref: DeadlineRef) => void
  emptyLabel: string
}): JSX.Element {
  return (
    <div className={styles.section}>
      <div className={styles.sectionTitle}>
        {title} <span className={styles.count}>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className={styles.empty}>{emptyLabel}</div>
      ) : (
        <div className={styles.list}>
          {items.map((d) => (
            <button key={d.deadlineId} className={styles.row} onClick={() => onJump(d)}>
              <span className={styles.rowText}>{d.nodeText || '(untitled item)'}</span>
              <span className={styles.rowMeta}>
                {d.itemName} · {d.sectionName}
              </span>
              <span className={styles.rowDate}>{format(parseISO(d.date), 'MMM d')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
