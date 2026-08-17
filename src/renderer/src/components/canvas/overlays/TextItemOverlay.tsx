import { useEffect, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'
import { Bold, Italic, Strikethrough } from 'lucide-react'
import type { TextItem } from '@renderer/state/boardStore'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useHistoryStore } from '@renderer/state/historyStore'
import type { OverlayRect } from '@renderer/hooks/useStageOverlayRect'
import styles from './TextItemOverlay.module.css'

interface Props {
  item: TextItem
  rect: OverlayRect
}

const FONT_OPTIONS = [
  { label: 'Sans', value: 'Inter, system-ui, sans-serif' },
  { label: 'Serif', value: 'Georgia, serif' },
  { label: 'Mono', value: 'Menlo, monospace' },
  { label: 'Handwritten', value: '"Bradley Hand", cursive' }
]

// Applies to the whole text card rather than a selection range — a single
// base size is what "change the font size" means for a board card, and it
// avoids needing a custom tiptap mark just to store per-run sizes.
const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48]

const HIGHLIGHT_COLORS = ['#fff59d', '#a5d8ff', '#b2f2bb', '#ffc9c9', 'transparent']
const TEXT_COLORS = ['#cccccc', '#f14c4c', '#cca700', '#3794ff', '#89d185']

// Rendered as a plain React SIBLING of <CanvasStage> (see CanvasView), never
// as a child inside <Stage>/<Layer>: react-konva's custom reconciler owns
// everything under <Stage>, including any portal created from within it —
// portaling DOM there crashes the reconciler. This is also required for
// true per-character mixed rich-text formatting (bold one word, italic
// another), which Konva's canvas-based Text cannot express.
//
// Click routing: this overlay's editable region only has pointer-events
// enabled while the item is in EDIT mode (double-clicked). Otherwise it's
// fully click-through, so single clicks reach the Konva BaseObject
// underneath for selection/drag/resize instead of being swallowed by the
// contentEditable region.
export function TextItemOverlay({ item, rect }: Props): JSX.Element | null {
  const updateItem = useBoardStore((s) => s.updateItem)
  const deleteItem = useBoardStore((s) => s.deleteItem)
  const pushUndo = useHistoryStore((s) => s.pushUndo)
  const selectedItemId = useUiStore((s) => s.selectedItemId)
  const editingItemId = useUiStore((s) => s.editingItemId)
  const stopEditing = useUiStore((s) => s.stopEditing)
  const selected = selectedItemId === item.id
  const isEditing = editingItemId === item.id
  // Snapshot taken once at the moment editing begins — the whole typing
  // session (every keystroke's onUpdate) commits to the store live, but
  // only counts as ONE undo step, captured here rather than per-keystroke.
  const editSessionSnapshotTaken = useRef(false)

  const editor = useEditor(
    {
      extensions: [StarterKit, TextStyle, Color, FontFamily, Highlight.configure({ multicolor: true })],
      content: item.content,
      onUpdate: ({ editor: ed }) => {
        void updateItem(item.id, { content: ed.getJSON() })
      },
      onBlur: ({ editor: ed }) => {
        stopEditing()
        // An empty text box serves no purpose once the user clicks away.
        if (ed.isEmpty) void deleteItem(item.id)
      },
      editorProps: {
        handleKeyDown: (view, event) => {
          if (event.key === 'Escape') {
            view.dom.blur()
            return true
          }
          return false
        }
      }
    },
    [item.id]
  )

  // Entering edit mode (double-click) should immediately focus the editor
  // so the user can start typing without a third click, and snapshot the
  // pre-edit state exactly once for undo.
  useEffect(() => {
    if (isEditing && editor && !editor.isFocused) {
      editor.commands.focus('end')
    }
    if (isEditing && !editSessionSnapshotTaken.current) {
      editSessionSnapshotTaken.current = true
      const { items, connectors } = useBoardStore.getState()
      pushUndo(item.sectionId, {
        items: items.filter((i) => i.sectionId === item.sectionId),
        connectors: connectors.filter((c) => c.sectionId === item.sectionId)
      })
    }
    if (!isEditing) {
      editSessionSnapshotTaken.current = false
    }
  }, [isEditing, editor, item.sectionId, pushUndo])

  if (!editor) return null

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
      {selected && (
        <div className={styles.toolbar}>
          <select
            className={styles.fontSelect}
            onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
            defaultValue={item.fontFamily}
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <select
            className={styles.fontSizeSelect}
            value={item.fontSize ?? 14}
            onChange={(e) =>
              void updateItem(item.id, { fontSize: Number(e.target.value) })
            }
            title="Font size"
            aria-label="Font size"
          >
            {FONT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <button
            className={`${styles.toolBtn} ${editor.isActive('bold') ? styles.toolBtnActive : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={12} />
          </button>
          <button
            className={`${styles.toolBtn} ${editor.isActive('italic') ? styles.toolBtnActive : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={12} />
          </button>
          <button
            className={`${styles.toolBtn} ${editor.isActive('strike') ? styles.toolBtnActive : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={12} />
          </button>
          <div className={styles.swatchGroup}>
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                className={styles.colorSwatch}
                style={{ background: c }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor.chain().focus().setColor(c).run()}
              />
            ))}
          </div>
          <div className={styles.swatchGroup}>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c}
                className={styles.highlightSwatch}
                style={{ background: c === 'transparent' ? '#3c3c3c' : c }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  c === 'transparent'
                    ? editor.chain().focus().unsetHighlight().run()
                    : editor.chain().focus().setHighlight({ color: c }).run()
                }
              />
            ))}
          </div>
        </div>
      )}
      <div
        className={styles.editorWrap}
        style={{
          fontFamily: item.fontFamily,
          // Inherited by the tiptap content below (the stylesheet sizes
          // headings/paragraphs in em, so they scale with this).
          fontSize: item.fontSize ?? 14,
          pointerEvents: isEditing ? 'auto' : 'none',
          width: rect.width,
          height: rect.height,
          transform: `scale(${rect.scale})`,
          transformOrigin: 'top left'
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}
