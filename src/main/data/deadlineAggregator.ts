import type { DeadlineRef, TodoNode } from './schema'
import { boardStore } from './store'

function walkTodoTree(
  nodes: TodoNode[],
  itemId: string,
  itemName: string,
  boardId: string,
  boardName: string,
  out: DeadlineRef[]
): void {
  for (const node of nodes) {
    if (node.deadline) {
      out.push({
        deadlineId: node.deadline.id,
        date: node.deadline.date,
        itemId,
        itemName,
        boardId,
        boardName,
        nodeId: node.id,
        nodeText: node.text,
        done: node.done,
        repeat: node.deadline.repeat
      })
    }
    if (node.children.length > 0) {
      walkTodoTree(node.children, itemId, itemName, boardId, boardName, out)
    }
  }
}

// Flattens every deadline across every to-do list item, in every board,
// into one board-wide list — shared by the Calendar tab and the Alerts
// panel (lifeboard:deadlines:aggregate IPC channel) so both stay in sync
// off one source of truth.
export function aggregateDeadlines(): DeadlineRef[] {
  const { items, boards } = boardStore.getFullState()
  const boardsById = new Map(boards.map((s) => [s.id, s]))
  const refs: DeadlineRef[] = []

  for (const item of items) {
    if (item.type !== 'todo') continue
    const board = boardsById.get(item.boardId)
    walkTodoTree(
      item.children,
      item.id,
      item.name,
      item.boardId,
      board?.name ?? 'Unknown',
      refs
    )
  }

  return refs
}
