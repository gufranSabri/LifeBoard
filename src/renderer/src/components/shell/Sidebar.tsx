import { useState } from 'react'
import { ChevronsLeft, ChevronsRight, Home, Layers, Plus, Trash2, Pencil } from 'lucide-react'
import { useUiStore } from '@renderer/state/uiStore'
import { useBoardStore } from '@renderer/state/boardStore'
import styles from './Sidebar.module.css'

export function Sidebar(): JSX.Element {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const openTab = useUiStore((s) => s.openTab)
  const activeTabId = useUiStore((s) => s.activeTabId)

  const sections = useBoardStore((s) => s.sections)
  const createSection = useBoardStore((s) => s.createSection)
  const renameSection = useBoardStore((s) => s.renameSection)
  const deleteSection = useBoardStore((s) => s.deleteSection)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  const home = sections.find((s) => s.isHome)
  const otherSections = sections.filter((s) => !s.isHome).sort((a, b) => a.order - b.order)

  async function handleCreateSection(): Promise<void> {
    const section = await createSection('New Section')
    openTab(section.id)
    setEditingId(section.id)
    setEditingName(section.name)
  }

  function startEditing(id: string, currentName: string): void {
    setEditingId(id)
    setEditingName(currentName)
  }

  async function commitEditing(): Promise<void> {
    if (editingId && editingName.trim()) {
      await renameSection(editingId, editingName.trim())
    }
    setEditingId(null)
  }

  if (!sidebarOpen) {
    return (
      <div className={styles.collapsedRail}>
        <button
          className={styles.railButton}
          onClick={toggleSidebar}
          aria-label="Expand sidebar"
          title="Expand sidebar"
        >
          <ChevronsRight size={16} />
        </button>
      </div>
    )
  }

  return (
    <aside className={styles.sidebar}>
      <div className={styles.sidebarHeader}>
        <span className={styles.sidebarTitle}>Workspace</span>
        <button
          className={styles.railButton}
          onClick={toggleSidebar}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
        >
          <ChevronsLeft size={16} />
        </button>
      </div>

      {home && (
        <nav className={styles.nav}>
          <button
            className={`${styles.navItem} ${activeTabId === home.id ? styles.navItemActive : ''}`}
            onClick={() => openTab(home.id)}
          >
            <Home size={15} />
            <span>{home.name}</span>
          </button>
        </nav>
      )}

      <div className={styles.sectionGroup}>
        <div className={styles.sectionGroupHeader}>
          <div className={styles.sectionGroupLabel}>
            <Layers size={13} />
            <span>Sections</span>
          </div>
          <button
            className={styles.addButton}
            onClick={handleCreateSection}
            aria-label="New section"
            title="New section"
          >
            <Plus size={13} />
          </button>
        </div>
        <div className={styles.sectionList}>
          {otherSections.length === 0 ? (
            <div className={styles.emptySections}>No sections yet</div>
          ) : (
            otherSections.map((section) => (
              <div key={section.id} className={styles.sectionRow}>
                {editingId === section.id ? (
                  <input
                    className={styles.renameInput}
                    autoFocus
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onBlur={commitEditing}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitEditing()
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                  />
                ) : (
                  <button
                    className={`${styles.navItem} ${activeTabId === section.id ? styles.navItemActive : ''}`}
                    onClick={() => openTab(section.id)}
                  >
                    <span>{section.name}</span>
                  </button>
                )}
                <div className={styles.sectionActions}>
                  <button
                    className={styles.smallIconButton}
                    onClick={() => startEditing(section.id, section.name)}
                    aria-label="Rename section"
                    title="Rename"
                  >
                    <Pencil size={11} />
                  </button>
                  <button
                    className={styles.smallIconButton}
                    onClick={() => deleteSection(section.id)}
                    aria-label="Delete section"
                    title="Delete"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  )
}
