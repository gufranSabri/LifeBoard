import { useState } from 'react'
import { GitBranch, LayoutGrid } from 'lucide-react'
import { useBoardStore } from '@renderer/state/boardStore'
import { TimelineRow } from './TimelineRow'
import styles from './TimelineBoardView.module.css'

// Sentinel for the board filter's "every board" option — same pattern as
// DayTodoPanel's ALL_BOARDS (dashboard/DayTodoPanel.tsx).
const ALL_BOARDS = '__all__'

// TimelineBoard's page: every timeline stacked vertically, each its own
// horizontally-scrollable tree (see TimelineRow), filterable by which
// board's canvas holds the timeline's link item. `timelines` is already
// loaded as part of the app's initial full-state fetch (App.tsx's load()),
// so no separate fetch-on-mount here.
//
// Timelines are created only by placing a Timeline item on a board's canvas
// (see the canvas toolbar and TimelineLinkNode) — there is deliberately no
// "new timeline" affordance here, since that would create a second,
// placement-less entry point for the same underlying record.
export function TimelineBoardView(): JSX.Element {
  const timelines = useBoardStore((s) => s.timelines)
  const boards = useBoardStore((s) => s.boards)
  const homeBoardId = boards.find((b) => b.isHome)?.id ?? null
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null)
  const activeBoardId = selectedBoardId ?? homeBoardId

  const sorted = [...timelines]
    .filter((t) => activeBoardId === ALL_BOARDS || t.boardId === activeBoardId)
    .sort((a, b) => a.order - b.order)

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerTitle}>
          <GitBranch size={16} />
          <span>TimelineBoard</span>
        </div>
        <div className={styles.boardFilter}>
          <LayoutGrid size={13} className={styles.boardFilterIcon} />
          <select
            className={styles.boardSelect}
            value={activeBoardId ?? ''}
            onChange={(e) => setSelectedBoardId(e.target.value)}
            aria-label="Filter timelines by board"
          >
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
            <option value={ALL_BOARDS}>All boards</option>
          </select>
        </div>
      </div>

      <div className={styles.rows}>
        {sorted.length === 0 ? (
          <div className={styles.empty}>
            No timelines yet — add a Timeline item to a board&apos;s canvas to create one.
          </div>
        ) : (
          sorted.map((timeline) => <TimelineRow key={timeline.id} timeline={timeline} />)
        )}
      </div>
    </div>
  )
}
