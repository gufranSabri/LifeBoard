import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X, ChevronRight, ChevronDown, GripVertical, Repeat } from 'lucide-react'
import type { TodoNode, TodoRepeat } from '@renderer/state/boardStore'
import { TODO_INDENT_PX } from '../items/todoTree'
import styles from './TodoListOverlay.module.css'

// Done / past / today / future, driving the pill's color.
//
// `done` wins over the date: a completed task carries no urgency, so its
// deadline goes gray rather than staying red for something already handled.
//
// Dates are compared as calendar days in LOCAL time, not as timestamps:
// deadlines are stored as plain 'YYYY-MM-DD' with no timezone, and
// `new Date('2026-08-16')` parses that as UTC midnight — which is the previous
// local day for anyone west of UTC, so a deadline set for today would render
// as overdue. Building the date from its parts avoids that entirely.
function deadlineStatusClass(
  date: string,
  done: boolean
): 'deadlineDone' | 'deadlinePast' | 'deadlineToday' | 'deadlineFuture' {
  if (done) return 'deadlineDone'

  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return 'deadlineFuture'

  const due = new Date(y, m - 1, d)
  const today = new Date()
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())

  if (due.getTime() < todayMidnight.getTime()) return 'deadlinePast'
  if (due.getTime() === todayMidnight.getTime()) return 'deadlineToday'
  return 'deadlineFuture'
}

interface Props {
  node: TodoNode
  depth: number
  collapsed: boolean
  hasChildren: boolean
  indeterminate: boolean
  dragging: boolean
  onToggleCollapsed: (nodeId: string) => void
  onToggleDone: (nodeId: string, done: boolean) => void
  onTextChange: (nodeId: string, text: string) => void
  onAddChild: (parentId: string) => void
  onRemove: (nodeId: string) => void
  onSetDeadline: (nodeId: string, date: string) => void
  onRemoveDeadline: (nodeId: string) => void
  onSetRepeat: (nodeId: string, repeat: TodoRepeat | null) => void
  onDragStart: (nodeId: string, e: React.PointerEvent) => void
}

const REPEAT_OPTIONS: { value: TodoRepeat; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'annually', label: 'Annually' }
]

// Repeat picker, shown only once a deadline exists (a repeat is a property
// OF a deadline — there's nothing to recur without one). Collapsed to a
// single icon button when off, and to a labelled pill when a cadence is set,
// so a repeating item is identifiable at a glance.
function RepeatControl({
  value,
  onChange
}: {
  value: TodoRepeat | null
  onChange: (repeat: TodoRepeat | null) => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close on any outside click. Pointerdown rather than click so the menu is
  // gone before the underlying control reacts.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent): void => {
      const target = e.target as Node
      // The menu is portaled to <body>, so it is NOT inside wrapRef — it has
      // to be checked separately or clicking an option would count as an
      // outside click and close the menu before the option's onClick ran.
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    // Scrolling/panning the canvas moves the anchor out from under a fixed
    // menu, so just dismiss it rather than trying to track.
    const onDismiss = (): void => setOpen(false)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('wheel', onDismiss, { passive: true })
    window.addEventListener('resize', onDismiss)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('wheel', onDismiss)
      window.removeEventListener('resize', onDismiss)
    }
  }, [open])

  function toggleOpen(): void {
    if (open) {
      setOpen(false)
      return
    }
    const box = buttonRef.current?.getBoundingClientRect()
    if (box) {
      // Mirrors the CSS: 24px per item, 3px wrapper padding top and bottom,
      // plus 4px for the "Don't repeat" divider's margin + border when shown.
      const height = (REPEAT_OPTIONS.length + (value ? 1 : 0)) * 24 + 6 + (value ? 4 : 0)
      const width = 108 // .repeatMenu min-width
      const margin = 4

      // Flip above the button when there isn't room below, and clamp
      // horizontally so the menu never runs off either edge of the window.
      const openUp = box.bottom + height + margin > window.innerHeight && box.top > height + margin
      setMenuPos({
        top: openUp ? box.top - height - 3 : box.bottom + 3,
        left: Math.max(margin, Math.min(box.left, window.innerWidth - width - margin))
      })
    }
    setOpen(true)
  }

  const active = REPEAT_OPTIONS.find((o) => o.value === value)

  return (
    <div className={styles.repeatWrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        className={`${styles.repeatButton} ${value ? styles.repeatButtonActive : ''}`}
        onClick={toggleOpen}
        aria-label={active ? `Repeats ${active.label.toLowerCase()}` : 'Set repeat'}
        title={active ? `Repeats ${active.label.toLowerCase()}` : 'Repeat…'}
      >
        <Repeat size={11} />
        {active && <span>{active.label}</span>}
      </button>

      {/* Portaled to <body> because an ancestor (.scaler) carries a CSS
          `transform` for canvas zoom, and a transformed element becomes the
          containing block for its fixed-position descendants. Rendered in
          place, the menu's viewport coordinates were reinterpreted relative
          to that scaled box — which is what threw it far off the button.
          Escaping to the body makes `position: fixed` mean the viewport
          again, and also keeps the menu clear of the card's `overflow:
          hidden`. */}
      {open &&
        menuPos &&
        createPortal(
          <div className={styles.repeatMenu} role="menu" style={menuPos} ref={menuRef}>
            {REPEAT_OPTIONS.map((option) => (
              <button
                key={option.value}
                className={`${styles.repeatMenuItem} ${
                  value === option.value ? styles.repeatMenuItemActive : ''
                }`}
                role="menuitem"
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                {option.label}
              </button>
            ))}
            {value && (
              <button
                className={`${styles.repeatMenuItem} ${styles.repeatMenuItemClear}`}
                role="menuitem"
                onClick={() => {
                  onChange(null)
                  setOpen(false)
                }}
              >
                Don&apos;t repeat
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}

// A single flat row. The tree shape is expressed purely by `depth` padding —
// rows are rendered from a flattened list rather than recursively, so drag
// reordering can reason about a linear sequence of drop slots.
export function TodoRow({
  node,
  depth,
  collapsed,
  hasChildren,
  indeterminate,
  dragging,
  onToggleCollapsed,
  onToggleDone,
  onTextChange,
  onAddChild,
  onRemove,
  onSetDeadline,
  onRemoveDeadline,
  onSetRepeat,
  onDragStart
}: Props): JSX.Element {
  const [addingDeadline, setAddingDeadline] = useState(false)

  return (
    <div className={`${styles.rowGroup} ${dragging ? styles.rowGroupDragging : ''}`}>
      <div className={styles.row} style={{ paddingLeft: depth * TODO_INDENT_PX }}>
        <button
          className={styles.dragHandle}
          onPointerDown={(e) => onDragStart(node.id, e)}
          aria-label="Reorder item"
          title="Drag to reorder or change nesting"
        >
          <GripVertical size={20} strokeWidth={2.5} />
        </button>
        <button
          className={styles.collapseButton}
          onClick={() => onToggleCollapsed(node.id)}
          style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
          aria-label={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={node.done}
          ref={(el) => {
            if (el) el.indeterminate = indeterminate
          }}
          onChange={(e) => onToggleDone(node.id, e.target.checked)}
        />
        <input
          type="text"
          className={`${styles.textInput} ${node.done ? styles.textDone : ''}`}
          value={node.text}
          placeholder="Checklist item…"
          onChange={(e) => onTextChange(node.id, e.target.value)}
        />
        <button
          className={styles.rowIconButton}
          onClick={() => onAddChild(node.id)}
          aria-label="Add child item"
          title="Add child item"
        >
          <Plus size={16} />
        </button>
        <button
          className={styles.rowIconButton}
          onClick={() => onRemove(node.id)}
          aria-label="Delete item"
          title="Delete item"
        >
          <X size={16} />
        </button>
      </div>

      {/* Aligned under the text input: grip(22) + gap(1) + chevron(18) +
          gap(1) + checkbox's 2px margin + checkbox(15) + gap(1) + the
          input's own 4px padding. */}
      <div className={styles.deadlineRow} style={{ paddingLeft: depth * TODO_INDENT_PX + 64 }}>
        {node.deadline ? (
          <>
            <span
              className={`${styles.deadlinePill} ${
                styles[deadlineStatusClass(node.deadline.date, node.done)]
              }`}
            >
              {new Date(node.deadline.date).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric'
              })}
              <button
                className={styles.deadlinePillRemove}
                onClick={() => onRemoveDeadline(node.id)}
                aria-label="Remove deadline"
              >
                <X size={11} />
              </button>
            </span>
            <RepeatControl
              value={node.deadline.repeat}
              onChange={(repeat) => onSetRepeat(node.id, repeat)}
            />
          </>
        ) : addingDeadline ? (
          <input
            type="date"
            className={styles.dateInput}
            autoFocus
            onChange={(e) => {
              if (e.target.value) onSetDeadline(node.id, e.target.value)
              setAddingDeadline(false)
            }}
            onBlur={() => setAddingDeadline(false)}
          />
        ) : (
          <button className={styles.addDeadlineButton} onClick={() => setAddingDeadline(true)}>
            + deadline
          </button>
        )}
      </div>
    </div>
  )
}
