import { useMemo, useState } from 'react'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import type { Timeline, TimelineCheckpoint } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { selectTodoRefs } from '@renderer/state/timelineSelectors'
import { CheckpointNode } from './CheckpointNode'
import { AddCheckpointDialog } from './AddCheckpointDialog'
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

// One timeline: an editable name above a horizontally-scrollable tree.
// Generations lay out left-to-right as flex columns; siblings stack
// vertically within a column and each connects up to its parent with a
// simple SVG line, matching the branching (never merging) ASCII tree from
// the spec.
export function TimelineRow({ timeline }: TimelineRowProps): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const boards = useBoardStore((s) => s.boards)
  const renameTimeline = useBoardStore((s) => s.renameTimeline)
  const deleteTimeline = useBoardStore((s) => s.deleteTimeline)

  const [editingName, setEditingName] = useState<string | null>(null)
  const [addingAfter, setAddingAfter] = useState<TimelineCheckpoint | null>(null)

  const todoRefs = useMemo(() => selectTodoRefs(items, boards), [items, boards])
  const todoRefByKey = useMemo(() => {
    const map = new Map<string, (typeof todoRefs)[number]>()
    for (const ref of todoRefs) map.set(`${ref.itemId}::${ref.nodeId}`, ref)
    return map
  }, [todoRefs])

  const tree = useMemo(() => buildTree(timeline.checkpoints), [timeline.checkpoints])

  // Generations = BFS levels of the tree, each rendered as one column.
  const generations = useMemo(() => {
    if (!tree) return []
    const levels: TreeNode[][] = []
    let frontier = [tree]
    while (frontier.length > 0) {
      levels.push(frontier)
      frontier = frontier.flatMap((n) => n.children)
    }
    return levels
  }, [tree])

  async function commitRename(): Promise<void> {
    const trimmed = editingName?.trim()
    if (trimmed) await renameTimeline(timeline.id, trimmed)
    setEditingName(null)
  }

  return (
    <div className={styles.row}>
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
        {generations.map((level, i) => (
          <div key={i} className={styles.generation}>
            {level.map((node) => (
              <div key={node.checkpoint.id} className={styles.generationSlot}>
                <CheckpointNode
                  checkpoint={node.checkpoint}
                  linkedTodo={
                    node.checkpoint.linkedTodo
                      ? (todoRefByKey.get(
                          `${node.checkpoint.linkedTodo.itemId}::${node.checkpoint.linkedTodo.nodeId}`
                        ) ?? null)
                      : null
                  }
                  onAddChild={() => setAddingAfter(node.checkpoint)}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      {addingAfter && (
        <AddCheckpointDialog
          timelineId={timeline.id}
          parentId={addingAfter.id}
          parentName={addingAfter.name}
          onClose={() => setAddingAfter(null)}
        />
      )}
    </div>
  )
}
