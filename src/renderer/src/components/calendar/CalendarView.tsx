import { useEffect, useState } from 'react'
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
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useBoardStore, type DeadlineRef } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './CalendarView.module.css'

const PRIORITY_DOT_LIMIT = 3

// Board-wide deadline calendar — every deadline from every to-do item in
// every section, plotted on the day it falls. Clicking a day opens a
// popover listing that day's deadlines; clicking one switches to (or
// opens) that item's section tab and focuses/selects it on canvas.
export function CalendarView(): JSX.Element {
  const deadlines = useBoardStore((s) => s.deadlines)
  const refreshDeadlines = useBoardStore((s) => s.refreshDeadlines)
  const openTab = useUiStore((s) => s.openTab)
  const requestFocusItem = useUiStore((s) => s.requestFocusItem)

  const [monthCursor, setMonthCursor] = useState(() => new Date())
  const [openDay, setOpenDay] = useState<string | null>(null)

  useEffect(() => {
    void refreshDeadlines()
  }, [refreshDeadlines])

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

  function jumpTo(ref: DeadlineRef): void {
    openTab(ref.sectionId)
    requestFocusItem(ref.itemId)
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
          const inMonth = isSameMonth(day, monthCursor)
          const isOpen = openDay === key

          return (
            <div
              key={key}
              className={`${styles.cell} ${!inMonth ? styles.cellDimmed : ''} ${isToday(day) ? styles.cellToday : ''}`}
              onClick={() => dayDeadlines.length > 0 && setOpenDay(isOpen ? null : key)}
            >
              <span className={styles.dayNumber}>{format(day, 'd')}</span>
              {dayDeadlines.length > 0 && (
                <div className={styles.dots}>
                  {dayDeadlines.slice(0, PRIORITY_DOT_LIMIT).map((d) => (
                    <span key={d.deadlineId} className={`${styles.dot} ${d.done ? styles.dotDone : ''}`} />
                  ))}
                  {dayDeadlines.length > PRIORITY_DOT_LIMIT && (
                    <span className={styles.dotMore}>+{dayDeadlines.length - PRIORITY_DOT_LIMIT}</span>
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
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className={styles.footer}>
        {deadlines.length} deadline{deadlines.length === 1 ? '' : 's'} across the board
      </div>
    </div>
  )
}
