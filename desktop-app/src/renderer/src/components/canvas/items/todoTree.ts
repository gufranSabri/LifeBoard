import { nanoid } from 'nanoid'
import type { TodoNode, TodoRepeat } from '@renderer/state/boardStore'

// Pure tree-manipulation helpers for a to-do list's nested children. All
// functions return a NEW tree (never mutate in place) so React/zustand
// change detection works normally.

// Shared by the Konva node and the HTML overlay so the drawn rect and the
// interactive card agree on the floor height.
export const MIN_TODO_HEIGHT = 80
export const MIN_TODO_WIDTH = 220

// Per-depth indentation of a row, in canvas units.
export const TODO_INDENT_PX = 20

export function findNodePath(nodes: TodoNode[], nodeId: string, path: TodoNode[] = []): TodoNode[] | null {
  for (const node of nodes) {
    if (node.id === nodeId) return [...path, node]
    const found = findNodePath(node.children, nodeId, [...path, node])
    if (found) return found
  }
  return null
}

function mapNode(nodes: TodoNode[], nodeId: string, fn: (node: TodoNode) => TodoNode): TodoNode[] {
  return nodes.map((node) => {
    if (node.id === nodeId) return fn(node)
    if (node.children.length > 0) {
      return { ...node, children: mapNode(node.children, nodeId, fn) }
    }
    return node
  })
}

function setDoneRecursive(node: TodoNode, done: boolean): TodoNode {
  return { ...node, done, children: node.children.map((c) => setDoneRecursive(c, done)) }
}

// Down-cascade: checking/unchecking a node also checks/unchecks every
// descendant. Then up-cascade: walk back up the ancestor chain — a parent
// becomes checked once ALL its children are checked, and becomes unchecked
// the moment any child is unchecked.
export function toggleDone(tree: TodoNode[], nodeId: string, done: boolean): TodoNode[] {
  let next = mapNode(tree, nodeId, (node) => setDoneRecursive(node, done))

  const path = findNodePath(next, nodeId)
  if (!path) return next

  // Walk from the target's parent up to the root, recomputing each
  // ancestor's own `done` from its direct children's states.
  for (let i = path.length - 2; i >= 0; i--) {
    const ancestorId = path[i]!.id
    next = mapNode(next, ancestorId, (ancestor) => ({
      ...ancestor,
      done: ancestor.children.length > 0 && ancestor.children.every((c) => c.done)
    }))
  }

  return next
}

export function updateNodeText(tree: TodoNode[], nodeId: string, text: string): TodoNode[] {
  return mapNode(tree, nodeId, (node) => ({ ...node, text }))
}

export function setNodeDeadline(
  tree: TodoNode[],
  nodeId: string,
  deadline: { id: string; date: string; repeat?: TodoRepeat | null } | null
): TodoNode[] {
  return mapNode(tree, nodeId, (node) => ({
    ...node,
    deadline: deadline ? { ...deadline, repeat: deadline.repeat ?? null } : null
  }))
}

// Sets (or clears, with null) how often a node's deadline repeats. No-op if
// the node has no deadline — repeat is a property OF a deadline, so there's
// nothing to attach it to otherwise.
export function setNodeRepeat(
  tree: TodoNode[],
  nodeId: string,
  repeat: TodoRepeat | null
): TodoNode[] {
  return mapNode(tree, nodeId, (node) =>
    node.deadline ? { ...node, deadline: { ...node.deadline, repeat } } : node
  )
}

export function addChild(tree: TodoNode[], parentId: string | null): TodoNode[] {
  const newNode: TodoNode = { id: nanoid(10), text: '', done: false, deadline: null, children: [] }
  if (parentId === null) {
    return [...tree, newNode]
  }
  return mapNode(tree, parentId, (parent) => ({ ...parent, children: [...parent.children, newNode] }))
}

export function removeNode(tree: TodoNode[], nodeId: string): TodoNode[] {
  return tree
    .filter((n) => n.id !== nodeId)
    .map((n) => (n.children.length > 0 ? { ...n, children: removeNode(n.children, nodeId) } : n))
}

// Flattens the tree into a depth-annotated list for linear rendering
// (each row knows its own indentation level).
export interface FlatTodoRow {
  node: TodoNode
  depth: number
  parentId: string | null
}

export function flattenTree(tree: TodoNode[], depth = 0, parentId: string | null = null): FlatTodoRow[] {
  const out: FlatTodoRow[] = []
  for (const node of tree) {
    out.push({ node, depth, parentId })
    out.push(...flattenTree(node.children, depth + 1, node.id))
  }
  return out
}

// --- Drag-and-drop reordering -------------------------------------------
//
// Dragging replaces Tab/Shift+Tab: one gesture both reorders siblings and
// re-parents, because the drop target is a (parentId, index) slot rather
// than a direction. Depth is chosen by how far right the pointer is, the
// same affordance outliner apps use.

// Removes a node from anywhere in the tree, returning both the detached node
// and the tree without it. Splitting removal out this way means a move is
// always "detach, then insert", which can't duplicate or drop the subtree.
export function detachNode(
  tree: TodoNode[],
  nodeId: string
): { node: TodoNode | null; tree: TodoNode[] } {
  let detached: TodoNode | null = null

  function walk(nodes: TodoNode[]): TodoNode[] {
    const out: TodoNode[] = []
    for (const node of nodes) {
      if (node.id === nodeId) {
        detached = node
        continue
      }
      out.push(node.children.length > 0 ? { ...node, children: walk(node.children) } : node)
    }
    return out
  }

  const next = walk(tree)
  return { node: detached, tree: next }
}

// True if `maybeAncestorId` is the node itself or anywhere above `nodeId`.
// Guards the one move that would corrupt the tree: dropping a node into its
// own subtree, which would detach that whole branch from the root.
export function isSelfOrDescendant(tree: TodoNode[], nodeId: string, maybeDescendantId: string): boolean {
  const path = findNodePath(tree, maybeDescendantId)
  if (!path) return false
  return path.some((n) => n.id === nodeId)
}

// Inserts `node` as a child of `parentId` (null = root level) at `index`.
export function insertNode(
  tree: TodoNode[],
  node: TodoNode,
  parentId: string | null,
  index: number
): TodoNode[] {
  if (parentId === null) {
    const clamped = Math.max(0, Math.min(index, tree.length))
    return [...tree.slice(0, clamped), node, ...tree.slice(clamped)]
  }
  return mapNode(tree, parentId, (parent) => {
    const clamped = Math.max(0, Math.min(index, parent.children.length))
    return {
      ...parent,
      children: [...parent.children.slice(0, clamped), node, ...parent.children.slice(clamped)]
    }
  })
}

// Moves `nodeId` to the slot described by (`parentId`, `index`). No-op when
// the drop would put the node inside its own subtree.
export function moveNode(
  tree: TodoNode[],
  nodeId: string,
  parentId: string | null,
  index: number
): TodoNode[] {
  if (parentId !== null && isSelfOrDescendant(tree, nodeId, parentId)) return tree

  const { node, tree: without } = detachNode(tree, nodeId)
  if (!node) return tree
  return insertNode(without, node, parentId, index)
}
