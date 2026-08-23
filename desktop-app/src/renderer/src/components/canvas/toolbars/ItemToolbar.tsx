import { Type, StickyNote, ListChecks, GitBranch, FolderKanban } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import styles from './Toolbar.module.css'

const TOOLS = [
  { itemType: 'text' as const, label: 'Text', icon: Type, enabled: true },
  { itemType: 'postit' as const, label: 'Post-it Note', icon: StickyNote, enabled: true },
  { itemType: 'todo' as const, label: 'To-do List', icon: ListChecks, enabled: true },
  { itemType: 'timeline' as const, label: 'Timeline', icon: GitBranch, enabled: true },
  { itemType: 'board' as const, label: 'Board', icon: FolderKanban, enabled: true }
]

export function ItemToolbar(): JSX.Element {
  const armedTool = useUiStore((s) => s.armedTool)
  const setArmedTool = useUiStore((s) => s.setArmedTool)

  return (
    <div className={styles.toolbar}>
      {TOOLS.map(({ itemType, label, icon: Icon, enabled }) => {
        const isActive = armedTool?.kind === 'item' && armedTool.itemType === itemType
        return (
          <button
            key={itemType}
            className={`${styles.toolButton} ${isActive ? styles.toolButtonActive : ''}`}
            disabled={!enabled}
            onClick={() =>
              setArmedTool(
                isActive
                  ? null
                  : {
                      kind: 'item',
                      itemType: itemType as 'text' | 'postit' | 'todo' | 'board' | 'timeline'
                    }
              )
            }
            title={label}
            aria-label={label}
          >
            <Icon size={17} />
          </button>
        )
      })}
    </div>
  )
}
