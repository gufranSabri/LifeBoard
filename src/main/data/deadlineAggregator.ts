import type { DeadlineRef, TodoNode } from './schema'
import { boardStore } from './store'

function walkTodoTree(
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
      walkTodoTree(node.children, itemId, itemName, sectionId, sectionName, out)
    }
  }
}

// Flattens every deadline across every to-do list item, in every section,
// into one board-wide list — shared by the Calendar tab and the Alerts
// panel (lifeboard:deadlines:aggregate IPC channel) so both stay in sync
// off one source of truth.
export function aggregateDeadlines(): DeadlineRef[] {
  const { items, sections } = boardStore.getFullState()
  const sectionsById = new Map(sections.map((s) => [s.id, s]))
  const refs: DeadlineRef[] = []

  for (const item of items) {
    if (item.type !== 'todo') continue
    const section = sectionsById.get(item.sectionId)
    walkTodoTree(
      item.children,
      item.id,
      item.name,
      item.sectionId,
      section?.name ?? 'Unknown',
      refs
    )
  }

  return refs
}
