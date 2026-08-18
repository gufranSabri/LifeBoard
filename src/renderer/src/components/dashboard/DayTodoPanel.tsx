import { useMemo, useState } from 'react'
import { addDays, format, isToday, startOfDay } from 'date-fns'
import { ChevronLeft, ChevronRight, ListChecks, ArrowUpRight } from 'lucide-react'
import { useBoardStore, type DeadlineRef } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useDeadlines } from '@renderer/hooks/useDeadlines'
import { toggleDone } from '../canvas/items/todoTree'
import styles from './Dashboard.module.css'

// The selected day's to-dos, pulled from board-wide deadlines (the same
// aggregation the Calendar uses) so this panel and the canvas can never
// disagree. Checking a row here toggles the real to-do node on its canvas.
//
// Navigation is forward-only from today: the dashboard is for planning what's
// ahead, and past days are the Calendar's job.
export function DayTodoPanel(): JSX.Element {
  // Derived, not fetched — so checking a to-do on its canvas is reflected
  // here immediately (and vice versa) with no refresh call to coordinate.
  const deadlines = useDeadlines()
  const items = useBoardStore((s) => s.items)
  const updateItem = useBoardStore((s) => s.updateItem)
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)

  const [cursor, setCursor] = useState(() => startOfDay(new Date()))
  const atToday = isToday(cursor)

  const dayKey = format(cursor, 'yyyy-MM-dd')
  const dayDeadlines = useMemo(
    () => deadlines.filter((d) => d.date.slice(0, 10) === dayKey),
    [deadlines, dayKey]
  )

  const doneCount = dayDeadlines.filter((d) => d.done).length

  // Toggling from here rewrites the node inside its item's `children` tree,
  // since deadlines are a flattened view of that tree.
  //
  // Uses the same `toggleDone` the canvas uses rather than a local setter, so
  // the cascade behaves identically from both places: checking a parent checks
  // its descendants, and checking the last child auto-checks its ancestors. A
  // plain per-node write would have made the dashboard and the canvas disagree
  // about the same tree.
  async function toggle(ref: DeadlineRef, done: boolean): Promise<void> {
    const item = items.find((i) => i.id === ref.itemId)
    if (!item || item.type !== 'todo') return
    await updateItem(item.id, { children: toggleDone(item.children, ref.nodeId, done) })
  }

  function jumpTo(ref: DeadlineRef): void {
    openTab(ref.sectionId)
    requestFocusItem(ref.itemId)
  }

  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div className={styles.panelTitleGroup}>
          <ListChecks size={16} className={styles.panelIcon} />
          <h2 className={styles.panelTitle}>{atToday ? 'Today' : format(cursor, 'EEEE')}</h2>
        </div>
        <div className={styles.dayNav}>
          <button
            className={styles.dayNavButton}
            onClick={() => setCursor((c) => addDays(c, -1))
            }
            disabled={atToday}
            aria-label="Previous day"
            title={atToday ? "Can't go before today" : 'Previous day'}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className={styles.todayButton}
            onClick={() => setCursor(startOfDay(new Date()))}
            disabled={atToday}
          >
            Today
          </button>
          <button
            className={styles.dayNavButton}
            onClick={() => setCursor((c) => addDays(c, 1))}
            aria-label="Next day"
            title="Next day"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </header>

      <div className={styles.dayMeta}>
        <span className={styles.dayDate}>{format(cursor, 'MMMM d, yyyy')}</span>
        {dayDeadlines.length > 0 && (
          <span className={styles.dayCount}>
            {doneCount} of {dayDeadlines.length} done
          </span>
        )}
      </div>

      <div className={styles.todoList}>
        {dayDeadlines.length === 0 ? (
          <p className={styles.emptyHint}>
            {atToday
              ? 'Nothing due today. Enjoy the clear runway.'
              : `Nothing due on ${format(cursor, 'MMM d')}.`}
          </p>
        ) : (
          dayDeadlines.map((ref) => (
            <div
              key={`${ref.itemId}:${ref.nodeId}`}
              className={`${styles.todoRow} ${ref.done ? styles.todoRowDone : ''}`}
            >
              <input
                type="checkbox"
                className={styles.todoCheckbox}
                checked={ref.done}
                onChange={(e) => void toggle(ref, e.target.checked)}
                aria-label={ref.nodeText || 'Untitled task'}
              />
              <div className={styles.todoBody}>
                <span className={styles.todoText}>
                  {ref.nodeText || <em className={styles.untitled}>Untitled task</em>}
                </span>
                <span className={styles.todoSource}>
                  {ref.sectionName} · {ref.itemName}
                </span>
              </div>
              {ref.repeat && <span className={styles.repeatTag}>{ref.repeat}</span>}
              <button
                className={styles.jumpButton}
                onClick={() => jumpTo(ref)}
                aria-label="Open on canvas"
                title="Open on canvas"
              >
                <ArrowUpRight size={15} />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
