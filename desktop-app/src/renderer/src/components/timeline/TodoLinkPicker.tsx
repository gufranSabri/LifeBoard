import { useEffect, useMemo, useRef, useState } from 'react'
import { Link2, Search, X } from 'lucide-react'
import type { TodoRef } from '@renderer/state/timelineSelectors'
import styles from './TimelineRow.module.css'

interface TodoLinkPickerProps {
  todoRefs: TodoRef[]
  value: TodoRef[]
  onChange: (refs: TodoRef[]) => void
}

function refKey(ref: TodoRef): string {
  return `${ref.itemId}::${ref.nodeId}`
}

// Searchable, multi-select replacement for a plain <select> of every to-do
// across every board — that list can get long, and scanning an unfiltered
// dropdown for one item was the original complaint. Typing filters results
// live (case-insensitive substring over board/item/task text); picking a
// result ADDS it to the attached list shown right below the search bar
// (already-attached items are excluded from results and each has its own
// remove button), so it's always visible what's currently linked and
// attaching several to-dos is just picking each one in turn.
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

  const selectedKeys = useMemo(() => new Set(value.map(refKey)), [value])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const candidates = todoRefs.filter((ref) => !selectedKeys.has(refKey(ref)))
    if (!q) return candidates
    return candidates.filter((ref) =>
      `${ref.boardName} ${ref.itemName} ${ref.nodeText}`.toLowerCase().includes(q)
    )
  }, [todoRefs, query, selectedKeys])

  function add(ref: TodoRef): void {
    onChange([...value, ref])
    setQuery('')
  }

  function remove(ref: TodoRef): void {
    onChange(value.filter((v) => refKey(v) !== refKey(ref)))
  }

  return (
    <div className={styles.linkPicker} ref={containerRef}>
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

      {open && (
        <div className={styles.linkPickerResults}>
          {results.length === 0 ? (
            <div className={styles.linkPickerEmpty}>
              {todoRefs.length === value.length ? 'Every to-do is already attached' : 'No matching to-dos'}
            </div>
          ) : (
            results.map((ref) => (
              <button
                key={refKey(ref)}
                type="button"
                className={styles.linkPickerResultRow}
                onClick={() => add(ref)}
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

      {value.length > 0 && (
        <div className={styles.linkPickerAttached}>
          {value.map((ref) => (
            <div key={refKey(ref)} className={styles.linkPickerAttachedRow}>
              <Link2 size={11} className={styles.linkPickerIcon} />
              <span className={styles.linkPickerAttachedText}>
                {ref.nodeText || '(untitled)'}
                <span className={styles.linkPickerAttachedMeta}> · {ref.boardName} · {ref.itemName}</span>
              </span>
              <button
                type="button"
                className={styles.smallIconButton}
                onClick={() => remove(ref)}
                title="Remove"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
