import type { TodoNode } from '@renderer/state/boardStore'
import { TODO_INDENT_PX, flattenTree, isSelfOrDescendant, type FlatTodoRow } from './todoTree'

// Resolves an in-progress row drag into a concrete drop slot. Kept separate
// from the components so the "where would this land?" rules are testable and
// so the drag preview and the commit always use the same answer.

export interface DropTarget {
  parentId: string | null
  index: number
  // Depth the row would end up at — the indicator line is indented by this
  // so the drop's outcome is visible before releasing.
  depth: number
}

// Rows the dragged node may land between: the full flattened list minus the
// dragged subtree itself (you can't drop inside what you're carrying).
export function visibleDropRows(
  tree: TodoNode[],
  draggingId: string | null,
  collapsedIds: ReadonlySet<string>
): FlatTodoRow[] {
  const rows: FlatTodoRow[] = []
  // Depth of the shallowest subtree currently being skipped (because it is
  // the dragged node, or sits under a collapsed parent). Everything deeper
  // than this is hidden until we reach a row back at or above that depth.
  let hiddenAboveDepth: number | null = null

  for (const row of flattenTree(tree)) {
    if (hiddenAboveDepth !== null) {
      if (row.depth > hiddenAboveDepth) continue
      hiddenAboveDepth = null
    }

    if (row.node.id === draggingId) {
      hiddenAboveDepth = row.depth
      continue
    }

    rows.push(row)

    // Its children exist but aren't on screen, so they aren't drop slots.
    if (collapsedIds.has(row.node.id)) hiddenAboveDepth = row.depth
  }
  return rows
}

// Given the index of the gap the pointer is hovering (0 = above the first
// row, n = below the last) and how far right the pointer has moved, pick the
// parent/index/depth to drop into.
//
// The allowed depth range at a gap is bounded by the rows on either side: you
// can be at most one level deeper than the row above (becoming its child),
// and at least as shallow as the row below needs to stay attached.
export function resolveDropTarget(
  tree: TodoNode[],
  draggingId: string,
  rows: FlatTodoRow[],
  gapIndex: number,
  pointerDepth: number
): DropTarget | null {
  const above = rows[gapIndex - 1] ?? null
  const below = rows[gapIndex] ?? null

  const maxDepth = above ? above.depth + 1 : 0
  const minDepth = below ? below.depth : 0
  const depth = Math.max(minDepth, Math.min(pointerDepth, maxDepth))

  if (!above) {
    // Dropping above everything — always root level, first position.
    return { parentId: null, index: 0, depth: 0 }
  }

  // Walk up from the row above until we find the ancestor sitting at
  // `depth - 1`; that node is the new parent, and the dragged row slots in
  // right after the branch we walked out of.
  let parentId: string | null = null
  let index = 0

  if (depth === above.depth + 1) {
    // One level deeper than the row above → become its first child.
    parentId = above.node.id
    index = 0
  } else {
    // Same depth as, or shallower than, the row above → become the next
    // sibling of whichever ancestor of `above` sits at `depth`.
    const path = findRowAncestorAtDepth(tree, above, depth)
    if (!path) return null
    parentId = path.parentId
    index = path.index + 1
  }

  if (parentId !== null && isSelfOrDescendant(tree, draggingId, parentId)) return null

  return { parentId, index, depth }
}

// Finds the ancestor-or-self of `row` that sits at `depth`, returning its
// parent and its index within that parent — the anchor a sibling drop uses.
function findRowAncestorAtDepth(
  tree: TodoNode[],
  row: FlatTodoRow,
  depth: number
): { parentId: string | null; index: number } | null {
  const path = pathToNode(tree, row.node.id)
  if (!path) return null
  // path[0] is a root node, path[depth] is the ancestor at that depth.
  const target = path[depth]
  if (!target) return null
  const parent = depth === 0 ? null : path[depth - 1]!
  const siblings = parent ? parent.children : tree
  const index = siblings.findIndex((n) => n.id === target.id)
  if (index === -1) return null
  return { parentId: parent ? parent.id : null, index }
}

function pathToNode(nodes: TodoNode[], nodeId: string, acc: TodoNode[] = []): TodoNode[] | null {
  for (const node of nodes) {
    if (node.id === nodeId) return [...acc, node]
    const found = pathToNode(node.children, nodeId, [...acc, node])
    if (found) return found
  }
  return null
}

// Converts a horizontal pointer offset (relative to the list's left edge)
// into a depth, using the same indent step the rows render with.
export function pointerToDepth(offsetX: number): number {
  return Math.max(0, Math.round(offsetX / TODO_INDENT_PX))
}
