import { useEffect, useRef, useState } from 'react'
import { nanoid } from 'nanoid'
import { Plus } from 'lucide-react'
import type { TodoListItem, TodoNode } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'
import { setObjectRect } from '../primitives/objectRectRegistry'
import type { OverlayRect } from '@renderer/hooks/useStageOverlayRect'
import { TodoRow } from './TodoRow'
import {
  toggleDone,
  updateNodeText,
  setNodeDeadline,
  setNodeRepeat,
  addChild,
  removeNode,
  moveNode,
  flattenTree,
  MIN_TODO_HEIGHT,
  MIN_TODO_WIDTH,
  TODO_INDENT_PX,
  type FlatTodoRow
} from '../items/todoTree'
import {
  visibleDropRows,
  resolveDropTarget,
  pointerToDepth,
  type DropTarget
} from '../items/todoDrag'
import styles from './TodoListOverlay.module.css'

interface Props {
  item: TodoListItem
  rect: OverlayRect
  /** Moves every OTHER selected item by the same delta, so dragging this
   * card by its bar moves a multi-selection as one — matching what the
   * Konva-driven item types do. */
  onGroupDragEnd?: (dx: number, dy: number) => void
}

// Sibling overlay (never portaled into the Konva tree — see
// TextItemOverlay.tsx for why). This is the ENTIRE interactive to-do tree —
// checkboxes, text, deadlines, add/remove/indent — always live (no separate
// "edit mode" the way post-its/text have, since checklist interaction is
// inherently a lot of small always-clickable controls, not a single text
// blob to double-click into).
export function TodoListOverlay({ item, rect, onGroupDragEnd }: Props): JSX.Element {
  const updateItem = useBoardStore((s) => s.updateItem)
  const resizeItem = useBoardStore((s) => s.resizeItem)
  const moveItem = useBoardStore((s) => s.moveItem)
  const selectItem = useUiStore((s) => s.selectItem)
  const { commit } = useSectionHistory()
  const bodyRef = useRef<HTMLDivElement>(null)
  // Live measured content height (unscaled). Drives both the overlay's own
  // box and the persisted `h`, so the hit area can never disagree with what
  // is actually painted — including on the very first frame, before the
  // store round-trip has happened.
  const [contentH, setContentH] = useState<number | null>(null)

  const listRef = useRef<HTMLDivElement>(null)
  const [cardDragging, setCardDragging] = useState(false)
  // Live offset during a card drag, applied to the overlay's own position so
  // the DOM half tracks the pointer in step with the Konva rect beneath.
  const [cardDragOffset, setCardDragOffset] = useState<{ dx: number; dy: number } | null>(null)
  const cardDragRef = useRef<{
    pointerX: number
    pointerY: number
    originX: number
    originY: number
    lastX: number
    lastY: number
  } | null>(null)
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ gapIndex: number; target: DropTarget } | null>(null)
  const dragStateRef = useRef<{ nodeId: string; startX: number } | null>(null)
  // Mirrors `drop` into a ref so pointerup can read the latest target without
  // the move/up listeners needing to be re-bound on every hover change.
  const dropRef = useRef<{ gapIndex: number; target: DropTarget } | null>(null)
  dropRef.current = drop

  function toggleCollapsed(nodeId: string): void {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(nodeId)) next.delete(nodeId)
      else next.add(nodeId)
      return next
    })
  }

  function commitTree(next: typeof item.children): void {
    commit(item.sectionId, () => updateItem(item.id, { children: next }))
  }

  // Auto-grow WIDTH to fit the widest row's text, so nothing is squeezed to
  // the point of being unreadable.
  //
  // The text lives in flex-shrunk <input>s, whose DOM width is the *squeezed*
  // width — measuring those would just report the current (too-small) size
  // and never grow. So the natural width is measured off-DOM with a canvas
  // using the same font, per row, plus that row's fixed chrome (indent, grip,
  // chevron, checkbox, the two trailing buttons).
  useEffect(() => {
    const widest = measureWidestRow(item.children)
    const nextW = Math.max(MIN_TODO_WIDTH, Math.min(MAX_TODO_WIDTH, Math.ceil(widest)))
    // Only ever grows on its own; shrinking back is left to an explicit
    // width change so a card doesn't jitter narrower while text is deleted
    // mid-edit.
    if (nextW > item.w + 1) {
      // Read the live record rather than trusting this render's `item`: the
      // height effect below writes independently, and using a stale `h` here
      // would revert whatever it had just committed (and vice versa).
      const live = useBoardStore.getState().items.find((i) => i.id === item.id)
      void resizeItem(item.id, item.x, item.y, nextW, live?.h ?? item.h)
    }
  }, [item.children, item.id, item.w, item.h, item.x, item.y, resizeItem])

  // Auto-grow height to fit content. Observes the natural DOM height of the
  // body and syncs it back to the item's persisted `h` whenever content
  // changes it — not a history-worthy commit, it's a derived layout
  // adjustment.
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      // borderBoxSize (not contentRect) — the card's padding and 1px border
      // are part of the visible/clickable box, and contentRect excludes both,
      // which is what left the Konva rect and the DOM card slightly out of
      // sync in each direction.
      const measured = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
      const nextH = Math.max(MIN_TODO_HEIGHT, Math.ceil(measured))
      setContentH(nextH)
      if (Math.abs(nextH - item.h) > 1) {
        // Live width for the same reason the width effect reads live height:
        // these two run independently and must not clobber each other.
        const live = useBoardStore.getState().items.find((i) => i.id === item.id)
        void resizeItem(item.id, item.x, item.y, live?.w ?? item.w, nextH)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [item.id, item.h, item.w, item.x, item.y, resizeItem])

  // --- Drag the whole card via its top bar --------------------------------
  //
  // Konva owns dragging for every other item type, but this card's surface is
  // covered by its own DOM controls, so the gesture starts on an HTML element
  // and can't be handed to Konva's drag system. Instead the bar moves the
  // item directly: live position goes to the rect registry (so connectors
  // track it every frame, exactly as a Konva drag would), and the store is
  // written once on release.

  function handleCardDragStart(e: React.PointerEvent): void {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    // Selecting on grab matches clicking the card, and makes an immediate
    // follow-up action (delete, copy) apply to what was just moved.
    selectItem(item.id)
    setCardDragging(true)
    cardDragRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: item.x,
      originY: item.y,
      lastX: item.x,
      lastY: item.y
    }
  }

  useEffect(() => {
    if (!cardDragging) return

    function handleMove(e: PointerEvent): void {
      const drag = cardDragRef.current
      if (!drag) return
      // Screen pixels → canvas units: at 50% zoom a 10px pointer move is a
      // 20-unit move on the board.
      const nextX = drag.originX + (e.clientX - drag.pointerX) / rect.scale
      const nextY = drag.originY + (e.clientY - drag.pointerY) / rect.scale
      drag.lastX = nextX
      drag.lastY = nextY
      // Live-publish so attached connectors follow during the drag.
      setObjectRect(item.id, { x: nextX, y: nextY, w: item.w, h: item.h })
      setCardDragOffset({ dx: nextX - drag.originX, dy: nextY - drag.originY })
    }

    function handleUp(): void {
      const drag = cardDragRef.current
      cardDragRef.current = null
      setCardDragging(false)
      setCardDragOffset(null)
      if (!drag) return

      const dx = drag.lastX - drag.originX
      const dy = drag.lastY - drag.originY
      // A grab that never moved is a click, not a drag — don't push an undo
      // entry for it.
      if (dx === 0 && dy === 0) return

      commit(item.sectionId, () => {
        void moveItem(item.id, drag.lastX, drag.lastY)
        onGroupDragEnd?.(dx, dy)
      })
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [cardDragging, item.id, item.sectionId, item.w, item.h, rect.scale, commit, moveItem, onGroupDragEnd, selectItem])

  // --- Drag to reorder / re-nest ----------------------------------------
  //
  // Replaces Tab/Shift+Tab: dragging a row's handle both reorders it among
  // its siblings and changes its nesting depth, depending on where it is
  // dropped (vertical position picks the slot, horizontal picks the depth).

  const rows = flattenVisibleRows(item.children, collapsedIds)

  function handleDragStart(nodeId: string, e: React.PointerEvent): void {
    // Left button only, and don't let the gesture reach the Konva stage
    // underneath (which would start dragging the whole card instead).
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    setDraggingId(nodeId)
    dragStateRef.current = { nodeId, startX: e.clientX }
  }

  useEffect(() => {
    if (!draggingId) return

    function handleMove(e: PointerEvent): void {
      const listEl = listRef.current
      const state = dragStateRef.current
      if (!listEl || !state) return

      const listBox = listEl.getBoundingClientRect()
      // Undo the canvas zoom so offsets are in the list's own units.
      const localY = (e.clientY - listBox.top) / rect.scale
      const localX = (e.clientX - listBox.left) / rect.scale

      // Two different gap spaces are in play and must not be conflated:
      //  - renderGap indexes the rows actually on screen (the dragged row is
      //    still among them), and drives where the indicator line draws.
      //  - dropGap indexes `dropRows`, which excludes the dragged subtree,
      //    and is what the tree math needs.
      const renderGap = gapIndexAt(listEl, localY, rect.scale)
      const draggedRenderIdx = rows.findIndex((r) => r.node.id === draggingId)
      const dropGap = draggedRenderIdx !== -1 && renderGap > draggedRenderIdx ? renderGap - 1 : renderGap

      const dropRows = visibleDropRows(item.children, draggingId, collapsedIds)
      const target = resolveDropTarget(
        item.children,
        draggingId!,
        dropRows,
        dropGap,
        pointerToDepth(localX)
      )
      setDrop(target ? { gapIndex: renderGap, target } : null)
    }

    function handleUp(): void {
      const state = dragStateRef.current
      const pending = dropRef.current
      if (state && pending) {
        commitTree(moveNode(item.children, state.nodeId, pending.target.parentId, pending.target.index))
      }
      dragStateRef.current = null
      setDraggingId(null)
      setDrop(null)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
    // `rows` is derived from item.children + collapsedIds, both listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingId, item.children, collapsedIds, rect.scale])

  return (
    <div
      className={styles.overlay}
      style={{
        position: 'absolute',
        // While dragging, `rect` is still computed from the item's committed
        // x/y (the store isn't written until release), so the live offset is
        // added here to keep the card under the pointer.
        top: rect.top + (cardDragOffset ? cardDragOffset.dy * rect.scale : 0),
        left: rect.left + (cardDragOffset ? cardDragOffset.dx * rect.scale : 0),
        // Width only — the height is whatever the auto-grown content needs.
        // Sizing this box from the persisted `h` made the hit area disagree
        // with what's drawn: too tall when empty (h floors at 80), too short
        // right after adding a row (the ResizeObserver writes `h` a frame
        // late). Letting the content size the box keeps them identical.
        width: rect.width * rect.scale,
        height: (contentH ?? item.h) * rect.scale
      }}
    >
      <div
        className={styles.scaler}
        style={{ width: rect.width, transform: `scale(${rect.scale})`, transformOrigin: 'top left' }}
      >
        <div ref={bodyRef} className={styles.body}>
          {/* Dedicated drag handle for the whole card. The card's interior is
              full of its own controls (checkboxes, text inputs, per-row drag
              grips), so there was nowhere left to grab the item itself —
              this bar gives the card a grab area that can't be confused with
              row-level interaction. */}
          <div
            className={`${styles.cardDragBar} ${cardDragging ? styles.cardDragBarActive : ''}`}
            onPointerDown={handleCardDragStart}
            title="Drag to move this list"
            aria-label="Drag to move this list"
          />
          <div ref={listRef} className={styles.list}>
            {rows.map((row, i) => (
              <div
                key={row.node.id}
                className={styles.rowSlot}
                data-row-index={i}
                data-node-id={row.node.id}
              >
                {drop && drop.gapIndex === i && (
                  <div
                    className={styles.dropIndicator}
                    style={{ marginLeft: drop.target.depth * TODO_INDENT_PX }}
                  />
                )}
                <TodoRow
                  node={row.node}
                  depth={row.depth}
                  collapsed={collapsedIds.has(row.node.id)}
                  hasChildren={row.node.children.length > 0}
                  indeterminate={computeIndeterminate(row.node)}
                  dragging={draggingId === row.node.id}
                  onToggleCollapsed={toggleCollapsed}
                  onToggleDone={(nodeId, done) => commitTree(toggleDone(item.children, nodeId, done))}
                  onTextChange={(nodeId, text) => {
                    // Text edits are frequent (per keystroke) — don't push a new
                    // undo entry per character. Committed as a plain update; a
                    // dedicated undo checkpoint for text isn't critical here
                    // since the checklist item list itself is still undoable
                    // via add/remove/toggle actions.
                    void updateItem(item.id, { children: updateNodeText(item.children, nodeId, text) })
                  }}
                  onAddChild={(parentId) => commitTree(addChild(item.children, parentId))}
                  onRemove={(nodeId) => commitTree(removeNode(item.children, nodeId))}
                  onSetDeadline={(nodeId, date) =>
                    commitTree(setNodeDeadline(item.children, nodeId, { id: nanoid(10), date }))
                  }
                  onRemoveDeadline={(nodeId) => commitTree(setNodeDeadline(item.children, nodeId, null))}
                  onSetRepeat={(nodeId, repeat) =>
                    commitTree(setNodeRepeat(item.children, nodeId, repeat))
                  }
                  onDragStart={handleDragStart}
                />
              </div>
            ))}
            {/* Trailing slot so a row can be dropped below the last one. */}
            {drop && drop.gapIndex === rows.length && (
              <div
                className={styles.dropIndicator}
                style={{ marginLeft: drop.target.depth * TODO_INDENT_PX }}
              />
            )}
          </div>
          <button className={styles.addRootButton} onClick={() => commitTree(addChild(item.children, null))}>
            <Plus size={14} />
            <span>Add item</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Width measurement ---------------------------------------------------
//
// Everything in a row that is NOT the text, in px, summed from the CSS:
//   .body horizontal padding 8 + 8            = 16
//   1px border each side                      =  2
//   .dragHandle 16 + .collapseButton 18       = 34
//   .checkbox 15 + its 2px left margin        = 17
//   .textInput horizontal padding 4 + 4       =  8
//   two .rowIconButton (add / delete) 24 each = 48
// Row `gap` is 1px across ~5 gaps, plus a little slack so the last glyph
// never sits flush against the buttons.
const ROW_CHROME_WIDTH = 16 + 2 + 34 + 17 + 8 + 48 + 5 + 6

// Font of `.textInput`, in canvas units — must stay in sync with the
// stylesheet or the measurement drifts from what's actually rendered.
const TEXT_INPUT_FONT = '12.5px Inter, system-ui, sans-serif'

// Widest sensible card. Past this, wrapping/scrolling is better than a card
// that spans the whole board.
const MAX_TODO_WIDTH = 720

let measureCanvas: HTMLCanvasElement | null = null

// Natural rendered width of a string, without putting it in the DOM.
function measureTextWidth(text: string): number {
  if (!measureCanvas) measureCanvas = document.createElement('canvas')
  const ctx = measureCanvas.getContext('2d')
  if (!ctx) return 0
  ctx.font = TEXT_INPUT_FONT
  return ctx.measureText(text).width
}

// The width this card needs so its longest row displays in full — the max
// over every row of (that row's indent + its text + fixed chrome).
function measureWidestRow(tree: TodoNode[]): number {
  let widest = 0
  // Every row is measured, including ones hidden under a collapsed parent:
  // expanding a branch shouldn't force the card to jump wider.
  for (const { node, depth } of flattenTree(tree)) {
    const text = node.text || 'Checklist item…' // placeholder still needs to fit
    const rowWidth = depth * TODO_INDENT_PX + measureTextWidth(text) + ROW_CHROME_WIDTH
    if (rowWidth > widest) widest = rowWidth
  }
  return widest
}

// Tri-state checkbox visual: checked / unchecked / indeterminate (some but
// not all descendants done). Indeterminate is derived at render time, never
// stored.
function computeIndeterminate(node: TodoNode): boolean {
  if (node.children.length === 0) return false
  const doneCount = node.children.filter((c) => c.done || computeIndeterminate(c)).length
  const allDone = node.children.every((c) => c.done)
  return !allDone && doneCount > 0
}

// The rows actually on screen: the full flattened tree minus anything under
// a collapsed parent. Rendering flat (rather than recursively) is what lets
// the drag code treat drop positions as a simple linear list of gaps.
function flattenVisibleRows(tree: TodoNode[], collapsedIds: ReadonlySet<string>): FlatTodoRow[] {
  const out: FlatTodoRow[] = []
  let hiddenAboveDepth: number | null = null

  for (const row of flattenTree(tree)) {
    if (hiddenAboveDepth !== null) {
      if (row.depth > hiddenAboveDepth) continue
      hiddenAboveDepth = null
    }
    out.push(row)
    if (collapsedIds.has(row.node.id)) hiddenAboveDepth = row.depth
  }
  return out
}

// Which gap among the RENDERED rows the pointer is nearest, by comparing
// against each row's vertical midpoint. Gap i means "above row i"; a result
// of rows.length means "below everything". Measured from the live DOM so it
// stays correct regardless of per-row height (a row showing a deadline pill
// is taller than one showing the "+ deadline" button).
function gapIndexAt(listEl: HTMLElement, localY: number, scale: number): number {
  const slots = Array.from(listEl.querySelectorAll<HTMLElement>('[data-row-index]'))
  const listTop = listEl.getBoundingClientRect().top
  let gap = 0

  for (const slot of slots) {
    const box = slot.getBoundingClientRect()
    const midpoint = (box.top - listTop + box.height / 2) / scale
    if (localY < midpoint) break
    gap++
  }

  return gap
}
