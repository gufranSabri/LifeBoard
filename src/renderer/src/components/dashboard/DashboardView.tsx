import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Check, Pencil, X } from 'lucide-react'
import { useBoardStore } from '@renderer/state/boardStore'
import { ManifestoPanel } from './ManifestoPanel'
import { DayTodoPanel } from './DayTodoPanel'
import styles from './Dashboard.module.css'

// Time-of-day greeting. Uses the local clock, so it matches what the user
// sees on their own wall.
function greetingFor(hour: number): string {
  if (hour < 5) return 'Still up'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  if (hour < 21) return 'Good evening'
  return 'Good night'
}

export function DashboardView(): JSX.Element {
  const userName = useBoardStore((s) => s.userName)
  const loadUserName = useBoardStore((s) => s.loadUserName)
  const setUserName = useBoardStore((s) => s.setUserName)

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState(userName)
  // Re-render the greeting as the day advances, so an app left open overnight
  // doesn't keep saying "Good evening".
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    void loadUserName()
  }, [loadUserName])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  function commitName(): void {
    void setUserName(draftName)
    setEditingName(false)
  }

  return (
    <div className={styles.dashboard}>
      <header className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.greeting}>
            <span>{greetingFor(now.getHours())}, </span>
            {editingName ? (
              <span className={styles.nameEditRow}>
                <input
                  className={styles.nameInput}
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitName()
                    if (e.key === 'Escape') {
                      setDraftName(userName)
                      setEditingName(false)
                    }
                  }}
                  aria-label="Your name"
                />
                <button className={styles.nameAction} onClick={commitName} aria-label="Save name">
                  <Check size={15} />
                </button>
                <button
                  className={styles.nameAction}
                  onClick={() => {
                    setDraftName(userName)
                    setEditingName(false)
                  }}
                  aria-label="Cancel"
                >
                  <X size={15} />
                </button>
              </span>
            ) : (
              <button
                className={styles.nameButton}
                onClick={() => {
                  setDraftName(userName)
                  setEditingName(true)
                }}
                title="Click to change your name"
              >
                <span className={styles.name}>{userName}</span>
                <Pencil size={13} className={styles.nameEditHint} />
              </button>
            )}
            <span className={styles.exclaim}>!</span>
          </h1>
          <p className={styles.heroDate}>{format(now, 'EEEE, MMMM d')}</p>
        </div>
      </header>

      <div className={styles.columns}>
        <ManifestoPanel />
        <DayTodoPanel />
      </div>
    </div>
  )
}
