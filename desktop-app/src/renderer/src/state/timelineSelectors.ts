import type { Item, Board, TodoNode } from './boardStore'

// A linkable to-do node, flattened across every to-do item in every board —
// the picker list for attaching a checkpoint's optional read-only todo
// reference. Mirrors selectDeadlines' derive-don't-cache approach so the
// picker and any resolved display always reflect live to-do state.
export interface TodoRef {
  itemId: string
  itemName: string
  boardId: string
  boardName: string
  nodeId: string
  nodeText: string
  done: boolean
}

function walk(
  nodes: TodoNode[],
  itemId: string,
  itemName: string,
  boardId: string,
  boardName: string,
  out: TodoRef[]
): void {
  for (const node of nodes) {
    out.push({
      itemId,
      itemName,
      boardId,
      boardName,
      nodeId: node.id,
      nodeText: node.text,
      done: node.done
    })
    if (node.children.length > 0) {
      walk(node.children, itemId, itemName, boardId, boardName, out)
    }
  }
}

export function selectTodoRefs(items: Item[], boards: Board[]): TodoRef[] {
  const boardsById = new Map(boards.map((b) => [b.id, b]))
  const refs: TodoRef[] = []

  for (const item of items) {
    if (item.type !== 'todo') continue
    walk(item.children, item.id, item.name, item.boardId, boardsById.get(item.boardId)?.name ?? 'Unknown', refs)
  }

  return refs
}

export function resolveTodoRef(
  items: Item[],
  boards: Board[],
  itemId: string,
  nodeId: string
): TodoRef | null {
  return selectTodoRefs(items, boards).find((r) => r.itemId === itemId && r.nodeId === nodeId) ?? null
}
