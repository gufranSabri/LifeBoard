import { useEffect, useRef, useState } from 'react'
import { Plus, X, GripVertical, ScrollText } from 'lucide-react'
import { useBoardStore } from '@renderer/state/boardStore'
import styles from './Dashboard.module.css'

// The day's schedule: a flat ordered list of "time → what". Deliberately no
// nesting (unlike to-do lists) — a schedule is a sequence, not a hierarchy.
//
// `time` is free text rather than a time picker, so "09:00", "before 6", and
// "after standup" are all equally expressible.
export function ManifestoPanel(): JSX.Element {
  const manifesto = useBoardStore((s) => s.manifesto)
  const loadManifesto = useBoardStore((s) => s.loadManifesto)
  const addManifestoEntry = useBoardStore((s) => s.addManifestoEntry)
  const updateManifestoEntry = useBoardStore((s) => s.updateManifestoEntry)
  const deleteManifestoEntry = useBoardStore((s) => s.deleteManifestoEntry)
  const reorderManifesto = useBoardStore((s) => s.reorderManifesto)

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const dropIndexRef = useRef<number | null>(null)
  dropIndexRef.current = dropIndex
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void loadManifesto()
  }, [loadManifesto])

  const entries = [...manifesto].sort((a, b) => a.order - b.order)

  function handleDragStart(id: string, e: React.PointerEvent): void {
    if (e.button !== 0) return
    e.preventDefault()
    setDraggingId(id)
  }

  useEffect(() => {
    if (!draggingId) return

    function handleMove(e: PointerEvent): void {
      const listEl = listRef.current
      if (!listEl) return
      const rows = Array.from(listEl.querySelectorAll<HTMLElement>('[data-entry-row]'))
      let index = 0
      for (const row of rows) {
        const box = row.getBoundingClientRect()
        if (e.clientY < box.top + box.height / 2) break
        index++
      }
      setDropIndex(index)
    }

    function handleUp(): void {
      const target = dropIndexRef.current
      if (draggingId && target !== null) {
        const without = entries.filter((e) => e.id !== draggingId)
        const from = entries.findIndex((e) => e.id === draggingId)
        // The gap index counts the dragged row while it's still rendered, so
        // dropping below its own position is one slot too far.
        const insertAt = from !== -1 && target > from ? target - 1 : target
        const next = [
          ...without.slice(0, insertAt),
          entries[from]!,
          ...without.slice(insertAt)
        ]
        void reorderManifesto(next.map((e) => e.id))
      }
      setDraggingId(null)
      setDropIndex(null)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingId, manifesto])

  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div className={styles.panelTitleGroup}>
          <ScrollText size={16} className={styles.panelIcon} />
          <h2 className={styles.panelTitle}>Manifesto</h2>
        </div>
        <span className={styles.panelSubtitle}>Your plan for the day</span>
      </header>

      <div ref={listRef} className={styles.manifestoList}>
        {entries.length === 0 && (
          <p className={styles.emptyHint}>
            Nothing planned yet. Add your first block below to shape the day.
          </p>
        )}

        {entries.map((entry, i) => (
          <div key={entry.id} data-entry-row>
            {dropIndex === i && draggingId && <div className={styles.dropLine} />}
            <div
              className={`${styles.manifestoRow} ${
                draggingId === entry.id ? styles.manifestoRowDragging : ''
              }`}
            >
              <button
                className={styles.entryGrip}
                onPointerDown={(e) => handleDragStart(entry.id, e)}
                aria-label="Reorder"
                title="Drag to reorder"
              >
                <GripVertical size={18} strokeWidth={2.5} />
              </button>
              <input
                className={styles.timeInput}
                value={entry.time}
                placeholder="9:00 / before 6"
                aria-label="Time"
                onChange={(e) => void updateManifestoEntry(entry.id, { time: e.target.value })}
              />
              <input
                className={styles.entryTextInput}
                value={entry.text}
                placeholder="What are you doing?"
                aria-label="Activity"
                onChange={(e) => void updateManifestoEntry(entry.id, { text: e.target.value })}
              />
              <button
                className={styles.entryRemove}
                onClick={() => void deleteManifestoEntry(entry.id)}
                aria-label="Remove entry"
                title="Remove"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ))}
        {dropIndex === entries.length && draggingId && <div className={styles.dropLine} />}
      </div>

      <button className={styles.addEntryButton} onClick={() => void addManifestoEntry()}>
        <Plus size={15} />
        <span>Add to manifesto</span>
      </button>
    </section>
  )
}
