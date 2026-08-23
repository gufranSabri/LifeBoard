import type { Item, Board, TodoNode, Timeline } from './boardStore'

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

// Every checkpoint across every timeline, flattened — the Calendar's second,
// visually distinct marker type alongside todo deadlines (selectDeadlines).
export interface CheckpointRef {
  timelineId: string
  timelineName: string
  checkpointId: string
  date: string
  name: string
}

export function selectCheckpointRefs(timelines: Timeline[]): CheckpointRef[] {
  const refs: CheckpointRef[] = []
  for (const timeline of timelines) {
    for (const checkpoint of timeline.checkpoints) {
      refs.push({
        timelineId: timeline.id,
        timelineName: timeline.name,
        checkpointId: checkpoint.id,
        date: checkpoint.date,
        name: checkpoint.name
      })
    }
  }
  return refs
}
