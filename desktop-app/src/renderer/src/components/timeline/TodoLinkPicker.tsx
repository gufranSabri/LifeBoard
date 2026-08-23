import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { TodoRef } from '@renderer/state/timelineSelectors'
import styles from './TimelineRow.module.css'

interface TodoLinkPickerProps {
  todoRefs: TodoRef[]
  value: TodoRef | null
  onChange: (ref: TodoRef | null) => void
}

// Searchable replacement for a plain <select> of every to-do across every
// board — that list can get long, and scanning an unfiltered dropdown for
// one item was the whole complaint this exists to fix. Typing filters by
// board/item/task text (case-insensitive substring); picking a result or
// clearing goes through the same onChange as a native select would.
export function TodoLinkPicker({ todoRefs, value, onChange }: TodoLinkPickerProps): JSX.Element {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return todoRefs
    return todoRefs.filter((ref) =>
      `${ref.boardName} ${ref.itemName} ${ref.nodeText}`.toLowerCase().includes(q)
    )
  }, [todoRefs, query])

  function select(ref: TodoRef | null): void {
    onChange(ref)
    setQuery('')
    setOpen(false)
  }

  const label = value ? `${value.boardName} · ${value.itemName} · ${value.nodeText || '(untitled)'}` : ''

  return (
    <div className={styles.linkPicker} ref={containerRef}>
      {value && !open ? (
        <div className={styles.linkPickerSelected}>
          <span className={styles.linkPickerSelectedText}>{label}</span>
          <button type="button" className={styles.smallIconButton} onClick={() => select(null)} title="Clear link">
            <X size={12} />
          </button>
          <button
            type="button"
            className={styles.smallIconButton}
            onClick={() => setOpen(true)}
            title="Change linked to-do"
          >
            <Search size={12} />
          </button>
        </div>
      ) : (
        <div className={styles.linkPickerInputRow}>
          <Search size={12} className={styles.linkPickerIcon} />
          <input
            className={styles.linkPickerInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setOpen(true)}
            placeholder="Search to-dos across every board…"
          />
        </div>
      )}

      {open && (
        <div className={styles.linkPickerResults}>
          <button
            type="button"
            className={styles.linkPickerResultRow}
            onClick={() => select(null)}
          >
            No link
          </button>
          {results.length === 0 ? (
            <div className={styles.linkPickerEmpty}>No matching to-dos</div>
          ) : (
            results.map((ref) => (
              <button
                key={`${ref.itemId}::${ref.nodeId}`}
                type="button"
                className={styles.linkPickerResultRow}
                onClick={() => select(ref)}
              >
                <span className={styles.linkPickerResultText}>{ref.nodeText || '(untitled)'}</span>
                <span className={styles.linkPickerResultMeta}>
                  {ref.boardName} · {ref.itemName}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
