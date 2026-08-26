import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import type { Timeline, TimelineCheckpoint } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { selectTodoRefs } from '@renderer/state/timelineSelectors'
import { CheckpointNode } from './CheckpointNode'
import { AddCheckpointDialog } from './AddCheckpointDialog'
import { EditCheckpointDialog } from './EditCheckpointDialog'
import styles from './TimelineRow.module.css'

interface TimelineRowProps {
  timeline: Timeline
}

interface TreeNode {
  checkpoint: TimelineCheckpoint
  children: TreeNode[]
}

function buildTree(checkpoints: TimelineCheckpoint[]): TreeNode | null {
  const byParent = new Map<string | null, TimelineCheckpoint[]>()
  for (const c of checkpoints) {
    const list = byParent.get(c.parentId) ?? []
    list.push(c)
    byParent.set(c.parentId, list)
  }
  const root = checkpoints.find((c) => c.parentId === null)
  if (!root) return null

  function build(checkpoint: TimelineCheckpoint): TreeNode {
    const children = (byParent.get(checkpoint.id) ?? []).map(build)
    return { checkpoint, children }
  }
  return build(root)
}

// Fallback column width used only before real node widths have been
// measured (first paint) — see the columnX computation below, which
// otherwise derives each column's x-offset from the actual widest
// rendered pill in the PREVIOUS column, not a constant. A constant offset
// is what caused long labels to overlap their children: depth N+1 started
// at a fixed x regardless of how wide depth N's pills actually rendered.
const FALLBACK_COLUMN_WIDTH = 200
const COLUMN_GAP = 56
// Generous enough to fit a pill with a couple of linked-todo rows without
// overlapping its neighbor — a checkpoint can now carry multiple links (see
// CheckpointNode's .nodeLinks), so a fixed single-line pill height is no
// longer a safe assumption.
const ROW_HEIGHT = 96
const FALLBACK_NODE_HEIGHT = 34

interface LaidOutNode {
  checkpoint: TimelineCheckpoint
  depth: number
  x: number
  y: number // vertical center of the node
  children: LaidOutNode[]
}

// Classic node-link layout: each leaf takes one row; a parent is centered on
// the vertical span of its children's subtrees (recursively), so a node's Y
// always sits between the Y of its first and last child. This is what makes
// each connector line visually point at the correct parent even when
// sibling subtrees have very different sizes — unlike the old flat
// BFS-generation columns, where every node at a given depth shared one
// column with no positional link back to its specific parent.
//
// `columnX` maps depth -> x-offset for that column, derived from measured
// widths (see the effect below) rather than a fixed multiple of depth, so a
// long label in one column pushes every later column further right instead
// of being overlapped by it.
function layout(
  node: TreeNode,
  depth: number,
  rowCursor: { next: number },
  columnX: (depth: number) => number
): LaidOutNode {
  if (node.children.length === 0) {
    const row = rowCursor.next++
    return {
      checkpoint: node.checkpoint,
      depth,
      x: columnX(depth),
      y: row * ROW_HEIGHT + ROW_HEIGHT / 2,
      children: []
    }
  }
  const laidOutChildren = node.children.map((child) => layout(child, depth + 1, rowCursor, columnX))
  const firstY = laidOutChildren[0]!.y
  const lastY = laidOutChildren[laidOutChildren.length - 1]!.y
  return {
    checkpoint: node.checkpoint,
    depth,
    x: columnX(depth),
    y: (firstY + lastY) / 2,
    children: laidOutChildren
  }
}

function flatten(node: LaidOutNode, out: LaidOutNode[] = []): LaidOutNode[] {
  out.push(node)
  for (const child of node.children) flatten(child, out)
  return out
}

interface Edge {
  fromId: string
  fromX: number
  fromY: number
  toX: number
  toY: number
}

function collectEdges(node: LaidOutNode, out: Edge[] = []): Edge[] {
  for (const child of node.children) {
    out.push({
      fromId: node.checkpoint.id,
      fromX: node.x,
      fromY: node.y,
      toX: child.x,
      toY: child.y
    })
    collectEdges(child, out)
  }
  return out
}

// One timeline: an editable name above a horizontally-scrollable tree.
// Each checkpoint's parent is unambiguous by construction: nodes are
// positioned by a real recursive layout (not a flat per-depth column), and
// an SVG line is drawn for every parent→child edge using those exact
// coordinates — so a checkpoint's line always originates at ITS parent, not
// just "some node one column to the left".
export function TimelineRow({ timeline }: TimelineRowProps): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const renameTimeline = useBoardStore((s) => s.renameTimeline)
  const deleteTimeline = useBoardStore((s) => s.deleteTimeline)

  const [editingName, setEditingName] = useState<string | null>(null)
  const [addingAfter, setAddingAfter] = useState<TimelineCheckpoint | null>(null)
  const [editingCheckpoint, setEditingCheckpoint] = useState<TimelineCheckpoint | null>(null)

  // Jump-to-timeline support: TimelineLinkNode's "Go" button and Calendar's
  // checkpoint markers both open TIMELINE_TAB_ID then call
  // requestFocusTimeline — since every timeline shares that one pseudo-tab,
  // this is what actually scrolls the right row into view.
  const timelineFocusRequest = useUiStore((s) => s.timelineFocusRequest)
  const rowRef = useRef<HTMLDivElement>(null)
  const [highlighted, setHighlighted] = useState(false)
  useEffect(() => {
    if (timelineFocusRequest?.timelineId !== timeline.id) return
    rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlighted(true)
    const timer = setTimeout(() => setHighlighted(false), 1500)
    return () => clearTimeout(timer)
  }, [timelineFocusRequest, timeline.id])

  const todoRefs = useMemo(() => selectTodoRefs(items, boards), [items, boards])
  const todoRefByKey = useMemo(() => {
    const map = new Map<string, (typeof todoRefs)[number]>()
    for (const ref of todoRefs) map.set(`${ref.itemId}::${ref.nodeId}`, ref)
    return map
  }, [todoRefs])

  const tree = useMemo(() => buildTree(timeline.checkpoints), [timeline.checkpoints])

  // Each pill auto-sizes to its own label (see .node's white-space: nowrap),
  // so column x-offsets can't be a fixed multiple of depth — a long label
  // in column N would overlap column N+1. Instead: lay out once with a
  // fallback column width to get something on screen immediately, measure
  // every node's actual rendered width, then re-derive columnX from the
  // widest node in each column and lay out again with real offsets. This
  // settles after one extra frame; the fallback pass never lingers long
  // enough to be visible as a jump.
  const nodeElRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [nodeWidths, setNodeWidths] = useState<Map<string, number>>(new Map())
  const [nodeHeights, setNodeHeights] = useState<Map<string, number>>(new Map())

  const fallbackColumnX = useMemo(() => (depth: number) => depth * (FALLBACK_COLUMN_WIDTH + COLUMN_GAP), [])

  const provisional = useMemo(
    () => (tree ? layout(tree, 0, { next: 0 }, fallbackColumnX) : null),
    [tree, fallbackColumnX]
  )
  const provisionalNodes = useMemo(() => (provisional ? flatten(provisional) : []), [provisional])

  const columnX = useMemo(() => {
    const widthByDepth = new Map<number, number>()
    for (const node of provisionalNodes) {
      const measured = nodeWidths.get(node.checkpoint.id) ?? FALLBACK_COLUMN_WIDTH
      widthByDepth.set(node.depth, Math.max(widthByDepth.get(node.depth) ?? 0, measured))
    }
    const maxDepth = provisionalNodes.reduce((m, n) => Math.max(m, n.depth), 0)
    const offsets: number[] = [0]
    for (let d = 1; d <= maxDepth; d++) {
      const prevWidth = widthByDepth.get(d - 1) ?? FALLBACK_COLUMN_WIDTH
      offsets.push(offsets[d - 1]! + prevWidth + COLUMN_GAP)
    }
    return (depth: number) => offsets[depth] ?? depth * (FALLBACK_COLUMN_WIDTH + COLUMN_GAP)
  }, [provisionalNodes, nodeWidths])

  const laidOut = useMemo(() => (tree ? layout(tree, 0, { next: 0 }, columnX) : null), [tree, columnX])
  const nodes = useMemo(() => (laidOut ? flatten(laidOut) : []), [laidOut])
  const edges = useMemo(() => (laidOut ? collectEdges(laidOut) : []), [laidOut])

  const rowCount = nodes.filter((n) => n.children.length === 0).length
  const maxDepth = nodes.reduce((m, n) => Math.max(m, n.depth), 0)
  const widestAtMaxDepth = nodes
    .filter((n) => n.depth === maxDepth)
    .reduce((w, n) => Math.max(w, nodeWidths.get(n.checkpoint.id) ?? FALLBACK_COLUMN_WIDTH), 0)
  const canvasWidth =
    nodes.length > 0
      ? Math.max(...nodes.map((n) => n.x)) + widestAtMaxDepth
      : FALLBACK_COLUMN_WIDTH
  const canvasHeight = Math.max(rowCount * ROW_HEIGHT, ROW_HEIGHT)

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const nextWidths = new Map<string, number>()
      const nextHeights = new Map<string, number>()
      for (const node of provisionalNodes) {
        const el = nodeElRefs.current.get(node.checkpoint.id)
        if (el) {
          const rect = el.getBoundingClientRect()
          nextWidths.set(node.checkpoint.id, rect.width)
          nextHeights.set(node.checkpoint.id, rect.height)
        }
      }
      setNodeWidths(nextWidths)
      setNodeHeights(nextHeights)
    })
    return () => cancelAnimationFrame(raf)
  }, [provisionalNodes])

  async function commitRename(): Promise<void> {
    const trimmed = editingName?.trim()
    if (trimmed) await renameTimeline(timeline.id, trimmed)
    setEditingName(null)
  }

  return (
    <div ref={rowRef} className={`${styles.row} ${highlighted ? styles.rowHighlighted : ''}`}>
      <div className={styles.rowHeader}>
        {editingName !== null ? (
          <div className={styles.editNameRow}>
            <input
              className={styles.renameInput}
              autoFocus
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commitRename()
                if (e.key === 'Escape') setEditingName(null)
              }}
            />
            <button className={styles.smallIconButton} onClick={() => void commitRename()}>
              <Check size={12} />
            </button>
            <button className={styles.smallIconButton} onClick={() => setEditingName(null)}>
              <X size={12} />
            </button>
          </div>
        ) : (
          <>
            <span className={styles.rowTitle}>{timeline.name}</span>
            <button
              className={styles.smallIconButton}
              onClick={() => setEditingName(timeline.name)}
              aria-label="Rename timeline"
              title="Rename timeline"
            >
              <Pencil size={11} />
            </button>
            <button
              className={styles.smallIconButton}
              onClick={() => void deleteTimeline(timeline.id)}
              aria-label="Delete timeline"
              title="Delete timeline"
            >
              <Trash2 size={11} />
            </button>
          </>
        )}
      </div>

      <div className={styles.tree}>
        <div
          className={styles.treeCanvas}
          style={{ width: canvasWidth, height: canvasHeight }}
        >
          <svg className={styles.edgeLayer} width={canvasWidth} height={canvasHeight}>
            {edges.map((edge, i) => {
              // A gentle S-curve (cubic bezier, horizontal control offset)
              // reads more clearly than a straight or elbow line once
              // several siblings fan out to different rows. startX uses the
              // PARENT's own measured width, plus its "add child" button
              // just outside the pill, so the line always leaves from that
              // specific node's actual right edge.
              const parentWidth = nodeWidths.get(edge.fromId) ?? 140
              const startX = edge.fromX + parentWidth + 14
              const midX = (startX + edge.toX) / 2
              const endX = edge.toX
              return (
                <path
                  key={i}
                  d={`M ${startX} ${edge.fromY} C ${midX} ${edge.fromY}, ${midX} ${edge.toY}, ${endX} ${edge.toY}`}
                  fill="none"
                  className={styles.edgePath}
                />
              )
            })}
          </svg>
          {nodes.map((node) => {
            const height = nodeHeights.get(node.checkpoint.id) ?? FALLBACK_NODE_HEIGHT
            const linkedTodos = node.checkpoint.linkedTodos
              .map((link) => todoRefByKey.get(`${link.itemId}::${link.nodeId}`))
              .filter((ref): ref is NonNullable<typeof ref> => ref != null)
            return (
              <div
                key={node.checkpoint.id}
                ref={(el) => {
                  if (el) nodeElRefs.current.set(node.checkpoint.id, el)
                  else nodeElRefs.current.delete(node.checkpoint.id)
                }}
                className={styles.nodeSlot}
                style={{ left: node.x, top: node.y - height / 2 }}
              >
                <CheckpointNode
                  checkpoint={node.checkpoint}
                  linkedTodos={linkedTodos}
                  hasChildren={node.children.length > 0}
                  onAddChild={() => setAddingAfter(node.checkpoint)}
                  onEdit={() => setEditingCheckpoint(node.checkpoint)}
                />
              </div>
            )
          })}
        </div>
      </div>

      {addingAfter && (
        <AddCheckpointDialog
          timelineId={timeline.id}
          parentId={addingAfter.id}
          parentName={addingAfter.name}
          onClose={() => setAddingAfter(null)}
        />
      )}

      {editingCheckpoint && (
        <EditCheckpointDialog
          checkpoint={editingCheckpoint}
          siblingCheckpoints={timeline.checkpoints}
          onClose={() => setEditingCheckpoint(null)}
        />
      )}
    </div>
  )
}
