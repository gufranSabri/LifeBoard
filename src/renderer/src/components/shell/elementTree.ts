import type { Item } from '@renderer/state/boardStore'

// Builds and manipulates the sidebar's grouping outline.
//
// Unlike the to-do tree (genuinely nested arrays), canvas items stay a FLAT
// list and express their nesting through `parentId` + `listOrder`. That's
// deliberate: grouping here is a sidebar-only view concern, so it must not
// change the shape of the item data the canvas reads.

export interface ElementRow {
  item: Item
  depth: number
  hasChildren: boolean
}

// Flattens the parentId graph into the ordered, depth-annotated rows the
// list renders, skipping anything under a collapsed parent.
//
// Items whose parentId points at something missing (deleted out from under
// them, or belonging to another section) are treated as top-level rather
// than dropped, so an inconsistency can never make items vanish from the
// list — the one failure mode that would look like data loss.
export function buildElementRows(
  items: Item[],
  collapsedIds: ReadonlySet<string>
): ElementRow[] {
  const byId = new Map(items.map((i) => [i.id, i]))
  const childrenOf = new Map<string | null, Item[]>()

  for (const item of items) {
    const rawParent = item.parentId
    const parent = rawParent && byId.has(rawParent) ? rawParent : null
    // Guard against a cycle (a.parent = b, b.parent = a) making the walk
    // below never terminate.
    const key = parent && wouldCycle(item.id, parent, byId) ? null : parent
    const bucket = childrenOf.get(key)
    if (bucket) bucket.push(item)
    else childrenOf.set(key, [item])
  }

  for (const bucket of childrenOf.values()) {
    bucket.sort((a, b) => a.listOrder - b.listOrder || a.createdAt.localeCompare(b.createdAt))
  }

  const rows: ElementRow[] = []
  function walk(parentId: string | null, depth: number): void {
    for (const item of childrenOf.get(parentId) ?? []) {
      const kids = childrenOf.get(item.id) ?? []
      rows.push({ item, depth, hasChildren: kids.length > 0 })
      if (!collapsedIds.has(item.id)) walk(item.id, depth + 1)
    }
  }
  walk(null, 0)
  return rows
}

// True if making `parentId` the parent of `itemId` would close a loop.
function wouldCycle(itemId: string, parentId: string, byId: Map<string, Item>): boolean {
  let cursor: string | null = parentId
  const seen = new Set<string>()
  while (cursor) {
    if (cursor === itemId) return true
    if (seen.has(cursor)) return true
    seen.add(cursor)
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return false
}

// Every descendant of `itemId` (used to keep a drag from dropping an item
// inside its own subtree).
export function descendantIds(items: Item[], itemId: string): Set<string> {
  const childrenOf = new Map<string, Item[]>()
  for (const item of items) {
    if (!item.parentId) continue
    const bucket = childrenOf.get(item.parentId)
    if (bucket) bucket.push(item)
    else childrenOf.set(item.parentId, [item])
  }

  const out = new Set<string>()
  const stack = [itemId]
  while (stack.length > 0) {
    const current = stack.pop()!
    for (const child of childrenOf.get(current) ?? []) {
      if (out.has(child.id)) continue
      out.add(child.id)
      stack.push(child.id)
    }
  }
  return out
}

// The patches needed to move `movingId` into (`parentId`, `index`) among its
// new siblings. Returns one patch per item whose parentId or listOrder
// actually changes, so the caller can persist the minimum set.
export interface ElementPatch {
  id: string
  parentId: string | null
  listOrder: number
}

export function reparentPatches(
  items: Item[],
  movingId: string,
  parentId: string | null,
  index: number
): ElementPatch[] {
  const moving = items.find((i) => i.id === movingId)
  if (!moving) return []
  // Dropping an item into its own subtree would detach that whole branch.
  if (parentId !== null && (parentId === movingId || descendantIds(items, movingId).has(parentId))) {
    return []
  }

  const siblings = items
    .filter((i) => i.id !== movingId && (i.parentId ?? null) === parentId)
    .sort((a, b) => a.listOrder - b.listOrder || a.createdAt.localeCompare(b.createdAt))

  const clamped = Math.max(0, Math.min(index, siblings.length))
  const ordered = [...siblings.slice(0, clamped), moving, ...siblings.slice(clamped)]

  const patches: ElementPatch[] = []
  ordered.forEach((item, i) => {
    const nextParent = parentId
    if (item.id === movingId) {
      if ((item.parentId ?? null) !== nextParent || item.listOrder !== i) {
        patches.push({ id: item.id, parentId: nextParent, listOrder: i })
      }
      return
    }
    // Siblings only ever need their order rewritten, never their parent.
    if (item.listOrder !== i) {
      patches.push({ id: item.id, parentId: nextParent, listOrder: i })
    }
  })
  return patches
}
