import { useMemo, useState } from 'react'
import { addDays, format, isToday, startOfDay } from 'date-fns'
import { ChevronLeft, ChevronRight, ListChecks, ArrowUpRight, LayoutGrid } from 'lucide-react'
import { useBoardStore, type DeadlineRef } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useDeadlines } from '@renderer/hooks/useDeadlines'
import { toggleDone } from '../canvas/items/todoTree'
import styles from './Dashboard.module.css'

// Sentinel for the board filter's "every board" option. A string (rather
// than null) so it round-trips through the <select> value like any board id.
const ALL_BOARDS = '__all__'

// The selected day's to-dos, pulled from board-wide deadlines (the same
// aggregation the Calendar uses) so this panel and the canvas can never
// disagree. Checking a row here toggles the real to-do node on its canvas.
//
// Navigation is forward-only from today: the dashboard is for planning what's
// ahead, and past days are the Calendar's job.
//
// Filtered to one board at a time (HomeBoard by default) to keep the day view
// focused. The Alerts panel deliberately stays unfiltered — it answers "what
// needs attention anywhere", which is the opposite question.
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

  // Board filter. Defaults to HomeBoard; ALL_BOARDS shows every board's
  // to-dos. Resolved lazily (rather than seeded in useState) because boards
  // load asynchronously — on the first render the list is still empty, so
  // seeding from it would pin the filter to a stale value.
  const boards = useBoardStore((s) => s.boards)
  const homeBoardId = boards.find((b) => b.isHome)?.id ?? null
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null)
  const activeBoardId = selectedBoardId ?? homeBoardId
  const activeBoardName = boards.find((b) => b.id === activeBoardId)?.name ?? null

  const dayKey = format(cursor, 'yyyy-MM-dd')
  const dayDeadlines = useMemo(
    () =>
      deadlines.filter(
        (d) =>
          d.date.slice(0, 10) === dayKey &&
          (activeBoardId === ALL_BOARDS || d.boardId === activeBoardId)
      ),
    [deadlines, dayKey, activeBoardId]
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
    openTab(ref.boardId)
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

      <div className={styles.boardFilter}>
        <LayoutGrid size={13} className={styles.boardFilterIcon} />
        <select
          className={styles.boardSelect}
          value={activeBoardId ?? ''}
          onChange={(e) => setSelectedBoardId(e.target.value)}
          aria-label="Filter to-dos by board"
        >
          {boards.map((board) => (
            <option key={board.id} value={board.id}>
              {board.name}
            </option>
          ))}
          <option value={ALL_BOARDS}>All boards</option>
        </select>
      </div>

      <div className={styles.todoList}>
        {dayDeadlines.length === 0 ? (
          <p className={styles.emptyHint}>
            {atToday ? 'Nothing due today' : `Nothing due on ${format(cursor, 'MMM d')}`}
            {/* Name the board being filtered to, so an empty list never reads
                as "nothing due anywhere" when another board has items. */}
            {activeBoardId !== ALL_BOARDS && activeBoardName ? ` in ${activeBoardName}` : ''}
            {atToday && activeBoardId === ALL_BOARDS ? '. Enjoy the clear runway.' : '.'}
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
                {/* Drop the board name when filtered to a single board — it
                    would repeat the select's value on every row. */}
                <span className={styles.todoSource}>
                  {activeBoardId === ALL_BOARDS ? `${ref.boardName} · ${ref.itemName}` : ref.itemName}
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
