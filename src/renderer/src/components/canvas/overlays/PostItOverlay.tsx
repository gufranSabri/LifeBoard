import { useEffect, useState } from 'react'
import type { PostItItem, PostItColor } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'
import type { OverlayRect } from '@renderer/hooks/useStageOverlayRect'
import styles from './PostItOverlay.module.css'

interface Props {
  item: PostItItem
  rect: OverlayRect
}

const COLOR_SWATCHES: { color: PostItColor; hex: string; label: string }[] = [
  { color: 'yellow', hex: '#f4d35e', label: 'Yellow' },
  { color: 'blue', hex: '#8ecae6', label: 'Light Blue' },
  { color: 'pink', hex: '#e8a0bf', label: 'Light Pink' }
]

// Sibling overlay (never portaled into the Konva tree — see
// TextItemOverlay.tsx for why). Pieces, each shown under its own condition:
//  - color swatch row: visible whenever the post-it is selected (and not editing)
//  - editable textarea: only interactive while in edit mode (double-click),
//    same select-vs-edit split as text items
// Renaming lives only in the sidebar's Canvas element list now — no
// on-canvas name label.
export function PostItOverlay({ item, rect }: Props): JSX.Element {
  const updateItem = useBoardStore((s) => s.updateItem)
  const { commit } = useSectionHistory()
  const selectedItemId = useUiStore((s) => s.selectedItemId)
  const editingItemId = useUiStore((s) => s.editingItemId)
  const stopEditing = useUiStore((s) => s.stopEditing)
  const selected = selectedItemId === item.id
  const isEditing = editingItemId === item.id
  const [draft, setDraft] = useState(item.text)

  // Re-seed the draft from the latest committed text whenever edit mode is
  // (re)entered, so a stale in-memory draft from a previous session (or an
  // external change while not editing) never overwrites newer text.
  useEffect(() => {
    if (isEditing) setDraft(item.text)
  }, [isEditing, item.text])

  function commitText(): void {
    stopEditing()
    if (draft !== item.text) commit(item.sectionId, () => updateItem(item.id, { text: draft }))
  }

  return (
    <div
      className={styles.overlay}
      style={{
        position: 'absolute',
        top: rect.top,
        left: rect.left,
        width: rect.width * rect.scale,
        height: rect.height * rect.scale
      }}
    >
      {selected && !isEditing && (
        <div className={styles.swatchRow}>
          {COLOR_SWATCHES.map((s) => (
            <button
              key={s.color}
              className={`${styles.swatch} ${item.color === s.color ? styles.swatchActive : ''}`}
              style={{ background: s.hex }}
              title={s.label}
              aria-label={s.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commit(item.sectionId, () => updateItem(item.id, { color: s.color }))}
            />
          ))}
        </div>
      )}
      {isEditing && (
        <textarea
          autoFocus
          className={styles.textarea}
          style={{
            width: rect.width * rect.scale,
            height: rect.height * rect.scale,
            fontSize: 14 * rect.scale,
            padding: 12 * rect.scale
          }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(item.text)
              stopEditing()
            }
          }}
        />
      )}
    </div>
  )
}
