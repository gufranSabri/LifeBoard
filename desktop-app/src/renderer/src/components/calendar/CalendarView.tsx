import { useState } from 'react'
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  format,
  addMonths,
  subMonths,
  parseISO
} from 'date-fns'
import { ChevronLeft, ChevronRight, GitBranch } from 'lucide-react'
import type { DeadlineRef } from '@renderer/state/boardStore'
import type { CheckpointRef } from '@renderer/state/timelineSelectors'
import { useUiStore, TIMELINE_TAB_ID } from '@renderer/state/uiStore'
import { useDeadlines } from '@renderer/hooks/useDeadlines'
import { useCheckpointRefs } from '@renderer/hooks/useCheckpointRefs'
import styles from './CalendarView.module.css'

const PRIORITY_DOT_LIMIT = 3

// Board-wide deadline calendar — every deadline from every to-do item in
// every board, plus every timeline checkpoint (a visually distinct diamond
// marker, since the two are different concepts), plotted on the day each
// falls. Clicking a day opens a popover listing that day's items; clicking
// a deadline switches to (or opens) that item's board tab and
// focuses/selects it on canvas, while clicking a checkpoint opens
// TimelineBoard scrolled/highlighted to that timeline.
export function CalendarView(): JSX.Element {
  // Derived from items/timelines, so canvas/timeline edits show up here
  // immediately.
  const deadlines = useDeadlines()
  const checkpoints = useCheckpointRefs()
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)
  const requestFocusTimeline = useUiStore((s) => s.requestFocusTimeline)

  const [monthCursor, setMonthCursor] = useState(() => new Date())
  const [openDay, setOpenDay] = useState<string | null>(null)

  const monthStart = startOfMonth(monthCursor)
  const monthEnd = endOfMonth(monthCursor)
  const gridStart = startOfWeek(monthStart)
  const gridEnd = endOfWeek(monthEnd)
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  const byDay = new Map<string, DeadlineRef[]>()
  for (const d of deadlines) {
    const key = format(parseISO(d.date), 'yyyy-MM-dd')
    const list = byDay.get(key) ?? []
    list.push(d)
    byDay.set(key, list)
  }

  const byDayCheckpoints = new Map<string, CheckpointRef[]>()
  for (const c of checkpoints) {
    const key = format(parseISO(c.date), 'yyyy-MM-dd')
    const list = byDayCheckpoints.get(key) ?? []
    list.push(c)
    byDayCheckpoints.set(key, list)
  }

  function jumpTo(ref: DeadlineRef): void {
    openTab(ref.boardId)
    requestFocusItem(ref.itemId)
    setOpenDay(null)
  }

  function jumpToCheckpoint(ref: CheckpointRef): void {
    openTab(TIMELINE_TAB_ID)
    requestFocusTimeline(ref.timelineId)
    setOpenDay(null)
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button className={styles.navButton} onClick={() => setMonthCursor((d) => subMonths(d, 1))}>
          <ChevronLeft size={16} />
        </button>
        <span className={styles.monthLabel}>{format(monthCursor, 'MMMM yyyy')}</span>
        <button className={styles.navButton} onClick={() => setMonthCursor((d) => addMonths(d, 1))}>
          <ChevronRight size={16} />
        </button>
        <button className={styles.todayButton} onClick={() => setMonthCursor(new Date())}>
          Today
        </button>
      </div>

      <div className={styles.weekdays}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className={styles.weekday}>
            {d}
          </div>
        ))}
      </div>

      <div className={styles.grid}>
        {days.map((day) => {
          const key = format(day, 'yyyy-MM-dd')
          const dayDeadlines = byDay.get(key) ?? []
          const dayCheckpoints = byDayCheckpoints.get(key) ?? []
          const hasAny = dayDeadlines.length > 0 || dayCheckpoints.length > 0
          const inMonth = isSameMonth(day, monthCursor)
          const isOpen = openDay === key

          return (
            <div
              key={key}
              className={`${styles.cell} ${!inMonth ? styles.cellDimmed : ''} ${isToday(day) ? styles.cellToday : ''}`}
              onClick={() => hasAny && setOpenDay(isOpen ? null : key)}
            >
              <span className={styles.dayNumber}>{format(day, 'd')}</span>
              {hasAny && (
                <div className={styles.dots}>
                  {dayDeadlines.slice(0, PRIORITY_DOT_LIMIT).map((d) => (
                    <span key={d.deadlineId} className={`${styles.dot} ${d.done ? styles.dotDone : ''}`} />
                  ))}
                  {dayCheckpoints.slice(0, PRIORITY_DOT_LIMIT).map((c) => (
                    <span key={c.checkpointId} className={styles.checkpointMarker} />
                  ))}
                  {dayDeadlines.length + dayCheckpoints.length >
                    PRIORITY_DOT_LIMIT * 2 && (
                    <span className={styles.dotMore}>
                      +{dayDeadlines.length + dayCheckpoints.length - PRIORITY_DOT_LIMIT * 2}
                    </span>
                  )}
                </div>
              )}

              {isOpen && (
                <div className={styles.popover} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.popoverTitle}>{format(day, 'MMMM d, yyyy')}</div>
                  {dayDeadlines.map((d) => (
                    <button key={d.deadlineId} className={styles.popoverRow} onClick={() => jumpTo(d)}>
                      <span className={`${styles.popoverDot} ${d.done ? styles.dotDone : ''}`} />
                      <span className={styles.popoverText}>{d.nodeText || '(untitled item)'}</span>
                      <span className={styles.popoverMeta}>{d.itemName}</span>
                    </button>
                  ))}
                  {dayCheckpoints.map((c) => (
                    <button
                      key={c.checkpointId}
                      className={styles.popoverRow}
                      onClick={() => jumpToCheckpoint(c)}
                    >
                      <GitBranch size={11} className={styles.popoverCheckpointIcon} />
                      <span className={styles.popoverText}>{c.name || '(untitled checkpoint)'}</span>
                      <span className={styles.popoverMeta}>{c.timelineName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className={styles.footer}>
        {deadlines.length} deadline{deadlines.length === 1 ? '' : 's'} · {checkpoints.length} checkpoint
        {checkpoints.length === 1 ? '' : 's'} across the board
      </div>
    </div>
  )
}
