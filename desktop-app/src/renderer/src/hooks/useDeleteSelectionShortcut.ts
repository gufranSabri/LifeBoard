import { useEffect } from 'react'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'

export function useDeleteSelectionShortcut(): void {
  const deleteItem = useBoardStore((s) => s.deleteItem)
  const deleteConnector = useBoardStore((s) => s.deleteConnector)

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      const target = e.target as HTMLElement | null
      const isTyping =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable

      if (isTyping) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return

      const { selectedItemIds, selectedConnectorId, deselectAll } = useUiStore.getState()

      if (selectedItemIds.length > 0) {
        // Deletes the whole selection, not just the focused item.
        for (const id of selectedItemIds) void deleteItem(id)
        deselectAll()
      } else if (selectedConnectorId) {
        void deleteConnector(selectedConnectorId)
        deselectAll()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [deleteItem, deleteConnector])
}
