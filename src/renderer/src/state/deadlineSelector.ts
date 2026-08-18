import type { DeadlineRef, Item, Section, TodoNode } from './boardStore'

// Derives the board-wide deadline list from items + sections, rather than
// keeping a separate cached copy fetched over IPC.
//
// The cached approach is what let the Dashboard, Calendar and Alerts panel go
// stale: they each fetched a snapshot on mount, so checking a to-do on a
// canvas updated `items` but left those views showing the old `done` value
// until they happened to remount. Deriving means every consumer of a to-do's
// state reads the SAME source of truth and updates together, with no
// invalidation to remember.
//
// This mirrors the main process's aggregateDeadlines() exactly; that one still
// exists for IPC consumers, but the renderer no longer needs to ask.

function walk(
  nodes: TodoNode[],
  itemId: string,
  itemName: string,
  sectionId: string,
  sectionName: string,
  out: DeadlineRef[]
): void {
  for (const node of nodes) {
    if (node.deadline) {
      out.push({
        deadlineId: node.deadline.id,
        date: node.deadline.date,
        itemId,
        itemName,
        sectionId,
        sectionName,
        nodeId: node.id,
        nodeText: node.text,
        done: node.done,
        repeat: node.deadline.repeat
      })
    }
    if (node.children.length > 0) {
      walk(node.children, itemId, itemName, sectionId, sectionName, out)
    }
  }
}

export function selectDeadlines(items: Item[], sections: Section[]): DeadlineRef[] {
  const sectionsById = new Map(sections.map((s) => [s.id, s]))
  const refs: DeadlineRef[] = []

  for (const item of items) {
    if (item.type !== 'todo') continue
    walk(
      item.children,
      item.id,
      item.name,
      item.sectionId,
      sectionsById.get(item.sectionId)?.name ?? 'Unknown',
      refs
    )
  }

  return refs
}
