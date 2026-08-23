import type { Item } from '@renderer/state/boardStore'
import type { ElementRow } from './elementTree'
import { descendantIds } from './elementTree'

// Drop-slot resolution for the sidebar's grouping outline. Same model as the
// to-do list's drag (vertical position picks the gap, horizontal picks the
// depth), but operating on the flat parentId/listOrder representation.

export const ELEMENT_INDENT_PX = 14

export interface ElementDropTarget {
  parentId: string | null
  index: number
  depth: number
}

// Rows a drag may land between: everything except the dragged item and its
// own descendants.
export function droppableRows(rows: ElementRow[], items: Item[], draggingId: string): ElementRow[] {
  const excluded = descendantIds(items, draggingId)
  excluded.add(draggingId)
  return rows.filter((r) => !excluded.has(r.item.id))
}

// Resolves a gap (index into `rows`) plus a pointer depth into the concrete
// parent/index the item should move to.
//
// Allowed depth at a gap is bounded by its neighbours: at most one level
// deeper than the row above (becoming its first child), and no shallower
// than keeps the row below attached to its own parent.
export function resolveElementDrop(
  rows: ElementRow[],
  items: Item[],
  draggingId: string,
  gapIndex: number,
  pointerDepth: number
): ElementDropTarget | null {
  const above = rows[gapIndex - 1] ?? null
  const below = rows[gapIndex] ?? null

  if (!above) return { parentId: null, index: 0, depth: 0 }

  const maxDepth = above.depth + 1
  const minDepth = below ? below.depth : 0
  const depth = Math.max(minDepth, Math.min(pointerDepth, maxDepth))

  let parentId: string | null
  if (depth === above.depth + 1) {
    // One level deeper than the row above → become its first child.
    parentId = above.item.id
  } else {
    // Same or shallower → sibling of whichever ancestor of `above` sits at
    // `depth`. Walk up from `above` until we reach that level.
    let cursor: Item | null = above.item
    let cursorDepth = above.depth
    while (cursor && cursorDepth > depth) {
      const parent: Item | undefined = items.find((i) => i.id === cursor!.parentId)
      cursor = parent ?? null
      cursorDepth--
    }
    parentId = cursor ? (cursor.parentId ?? null) : null
  }

  if (parentId !== null) {
    if (parentId === draggingId) return null
    if (descendantIds(items, draggingId).has(parentId)) return null
  }

  // Index within the resolved parent: count how many of that parent's
  // children (excluding the dragged item) sit at or above this gap.
  const excluded = descendantIds(items, draggingId)
  excluded.add(draggingId)
  const precedingSiblings = rows
    .slice(0, gapIndex)
    .filter((r) => !excluded.has(r.item.id) && (r.item.parentId ?? null) === parentId)

  return { parentId, index: precedingSiblings.length, depth }
}

// Converts a horizontal pointer offset into a depth using the list's indent.
export function pointerToElementDepth(offsetX: number): number {
  return Math.max(0, Math.round(offsetX / ELEMENT_INDENT_PX))
}
