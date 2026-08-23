import { useState } from 'react'
import { GitBranch, Plus } from 'lucide-react'
import { useBoardStore } from '@renderer/state/boardStore'
import { TimelineRow } from './TimelineRow'
import styles from './TimelineBoardView.module.css'

// TimelineBoard's page: a "+ New Timeline" affordance, then every timeline
// stacked vertically, each its own horizontally-scrollable tree (see
// TimelineRow). `timelines` is already loaded as part of the app's initial
// full-state fetch (App.tsx's load()), so no separate fetch-on-mount here.
export function TimelineBoardView(): JSX.Element {
  const timelines = useBoardStore((s) => s.timelines)
  const createTimeline = useBoardStore((s) => s.createTimeline)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  const sorted = [...timelines].sort((a, b) => a.order - b.order)

  async function handleCreate(): Promise<void> {
    const trimmed = newName.trim()
    if (!trimmed) return
    await createTimeline(trimmed)
    setNewName('')
    setCreating(false)
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerTitle}>
          <GitBranch size={16} />
          <span>TimelineBoard</span>
        </div>
        {creating ? (
          <div className={styles.newTimelineForm}>
            <input
              className={styles.newTimelineInput}
              autoFocus
              placeholder="Timeline name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreate()
                if (e.key === 'Escape') setCreating(false)
              }}
            />
            <button className={styles.newTimelineButton} onClick={() => void handleCreate()}>
              Add
            </button>
            <button
              className={styles.newTimelineCancel}
              onClick={() => {
                setCreating(false)
                setNewName('')
              }}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button className={styles.newTimelineButton} onClick={() => setCreating(true)}>
            <Plus size={13} />
            <span>New Timeline</span>
          </button>
        )}
      </div>

      <div className={styles.rows}>
        {sorted.length === 0 ? (
          <div className={styles.empty}>No timelines yet — create one to get started.</div>
        ) : (
          sorted.map((timeline) => <TimelineRow key={timeline.id} timeline={timeline} />)
        )}
      </div>
    </div>
  )
}
