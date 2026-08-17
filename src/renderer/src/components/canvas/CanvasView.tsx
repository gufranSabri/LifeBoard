import { useCallback, useEffect, useRef, useState } from 'react'
import { CanvasStage, type CanvasStageHandle } from './CanvasStage'
import { CanvasToolbars } from './toolbars/CanvasToolbars'
import { ZoomToolbar } from './toolbars/ZoomToolbar'
import { TextItemNode } from './items/TextItemNode'
import { TextItemOverlay } from './overlays/TextItemOverlay'
import { PostItNode } from './items/PostItNode'
import { PostItOverlay } from './overlays/PostItOverlay'
import { SectionLinkNode } from './items/SectionLinkNode'
import { TodoListNode } from './items/TodoListNode'
import { TodoListOverlay } from './overlays/TodoListOverlay'
import { LineShape } from './primitives/LineShape'
import { useBoardStore } from '@renderer/state/boardStore'
import { useUiStore } from '@renderer/state/uiStore'
import { useSectionHistory } from '@renderer/hooks/useSectionHistory'
import { computeOverlayRect, type Viewport } from '@renderer/hooks/useStageOverlayRect'
import type { MarqueeRect } from '@renderer/hooks/useCanvasPanZoom'
import { useCopyPasteShortcut } from '@renderer/hooks/useCopyPasteShortcut'
import styles from './CanvasView.module.css'

interface Props {
  sectionId: string
  isActive?: boolean
}

export function CanvasView({ sectionId, isActive = true }: Props): JSX.Element {
  const items = useBoardStore((s) => s.items)
  const sections = useBoardStore((s) => s.sections)
  const connectors = useBoardStore((s) => s.connectors)
  const createItem = useBoardStore((s) => s.createItem)
  const createConnector = useBoardStore((s) => s.createConnector)
  const { commit } = useSectionHistory()

  const armedTool = useUiStore((s) => s.armedTool)
  const setArmedTool = useUiStore((s) => s.setArmedTool)
  const connectorSourceId = useUiStore((s) => s.connectorSourceId)
  const setConnectorSource = useUiStore((s) => s.setConnectorSource)
  const selectedConnectorId = useUiStore((s) => s.selectedConnectorId)
  const selectItem = useUiStore((s) => s.selectItem)
  const toggleItemInSelection = useUiStore((s) => s.toggleItemInSelection)
  const setSelectedItems = useUiStore((s) => s.setSelectedItems)
  const selectConnector = useUiStore((s) => s.selectConnector)
  const deselectAll = useUiStore((s) => s.deselectAll)
  const focusRequest = useUiStore((s) => s.focusRequest)
  const moveItem = useBoardStore((s) => s.moveItem)

  useCopyPasteShortcut(sectionId, isActive)

  // Set when a marquee drag finishes, consumed by the stage-click handler.
  const suppressNextCanvasClick = useRef(false)
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const handleViewportChange = useCallback((next: Viewport) => setViewport(next), [])
  const stageRef = useRef<CanvasStageHandle>(null)

  const sectionItems = items.filter((i) => i.sectionId === sectionId)
  const sectionConnectors = connectors.filter((c) => c.sectionId === sectionId)
  const textItems = sectionItems.filter((i) => i.type === 'text')
  const postItItems = sectionItems.filter((i) => i.type === 'postit')
  const todoItems = sectionItems.filter((i) => i.type === 'todo')

  function handleCanvasClick(point: { x: number; y: number }): void {
    // A marquee drag ends with Konva firing a stage click, which would run
    // the deselectAll below and instantly wipe what was just selected.
    // The marquee handler sets this flag; consume it and skip this click.
    if (suppressNextCanvasClick.current) {
      suppressNextCanvasClick.current = false
      return
    }
    if (armedTool?.kind === 'item') {
      const extra =
        armedTool.itemType === 'text'
          ? { content: { type: 'doc', content: [{ type: 'paragraph' }] } }
          : {}
      commit(sectionId, () =>
        createItem({ sectionId, type: armedTool.itemType, x: point.x, y: point.y, ...extra })
      )
      setArmedTool(null)
      return
    }
    // Clicking empty canvas while not placing anything just clears selection
    // (and cancels an in-progress connector draw, if any).
    deselectAll()
    setConnectorSource(null)
  }

  // Returns true if the click was consumed as a connector source/target pick
  // (so the item's own click behavior — e.g. a section pill opening its
  // tab — should NOT also happen for that same click).
  function handleItemClick(itemId: string, additive = false): boolean {
    if (armedTool?.kind === 'connector') {
      if (!connectorSourceId) {
        setConnectorSource(itemId)
      } else if (connectorSourceId !== itemId) {
        commit(sectionId, () => createConnector(sectionId, connectorSourceId, itemId, armedTool.style))
        setArmedTool(null)
      }
      return true
    }
    if (additive) toggleItemInSelection(itemId)
    else selectItem(itemId)
    return false
  }

  // Marquee release: select every item whose rect INTERSECTS the swept area
  // (rather than requiring full containment, which forces awkwardly large
  // sweeps to catch big items).
  function handleMarqueeEnd(rect: MarqueeRect | null, additive: boolean): void {
    if (!rect) {
      // A plain click on empty canvas — the click handler deselects, so
      // there's nothing to do here and nothing to suppress.
      return
    }
    // Swallow the click Konva emits at the end of this drag.
    suppressNextCanvasClick.current = true

    const hits = sectionItems
      .filter(
        (i) =>
          i.x < rect.x + rect.w && i.x + i.w > rect.x && i.y < rect.y + rect.h && i.y + i.h > rect.y
      )
      .map((i) => i.id)

    if (additive) {
      const existing = useUiStore.getState().selectedItemIds
      setSelectedItems([...new Set([...existing, ...hits])])
    } else {
      setSelectedItems(hits)
    }
  }

  // Applies a finished drag's delta to every OTHER selected item, so a
  // multi-selection moves as one. The dragged item commits its own position
  // through its node; this fills in the rest inside that same history entry.
  function handleGroupDragEnd(draggedId: string, dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return
    const { selectedItemIds } = useUiStore.getState()
    if (selectedItemIds.length < 2 || !selectedItemIds.includes(draggedId)) return

    const { items: allItems } = useBoardStore.getState()
    for (const id of selectedItemIds) {
      if (id === draggedId) continue
      const it = allItems.find((i) => i.id === id)
      if (!it) continue
      void moveItem(id, it.x + dx, it.y + dy)
    }
  }

  // "Jump to this element" (sidebar Canvas list click): pan the viewport to
  // center on the requested item and select it, but only if that item
  // actually lives in this section's canvas.
  useEffect(() => {
    if (!focusRequest) return
    const target = sectionItems.find((i) => i.id === focusRequest.itemId)
    if (!target) return
    stageRef.current?.panToRect(target)
    selectItem(target.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest])

  return (
    <div className={styles.canvasView}>
      <CanvasStage
        ref={stageRef}
        isActive={isActive}
        onCanvasClick={handleCanvasClick}
        onMarqueeEnd={handleMarqueeEnd}
        onViewportChange={handleViewportChange}
      >
        {sectionConnectors.map((connector) => (
          <LineShape
            key={connector.id}
            from={{ objectId: connector.fromItemId }}
            to={{ objectId: connector.toItemId }}
            style={connector.style}
            selected={selectedConnectorId === connector.id}
            onSelect={() => selectConnector(connector.id)}
          />
        ))}

        {sectionItems.map((item) => {
          const onClick = (additive: boolean): boolean => handleItemClick(item.id, additive)
          const onGroupDragEnd = (dx: number, dy: number): void =>
            handleGroupDragEnd(item.id, dx, dy)
          switch (item.type) {
            case 'text':
              return (
                <TextItemNode
                  key={item.id}
                  item={item}
                  onClick={onClick}
                  onGroupDragEnd={onGroupDragEnd}
                />
              )
            case 'postit':
              return (
                <PostItNode
                  key={item.id}
                  item={item}
                  onClick={onClick}
                  onGroupDragEnd={onGroupDragEnd}
                />
              )
            case 'todo':
              // No onGroupDragEnd here: this card is dragged from its
              // overlay's red bar, so the group-move is wired on
              // TodoListOverlay instead.
              return <TodoListNode key={item.id} item={item} onClick={onClick} />
            case 'section':
              return (
                <SectionLinkNode
                  key={item.id}
                  item={item}
                  section={sections.find((s) => s.id === item.linkedSectionId)}
                  onClick={onClick}
                  onGroupDragEnd={onGroupDragEnd}
                />
              )
            default:
              return null
          }
        })}
      </CanvasStage>

      {/* All HTML overlays live inside this clipping layer so they are cropped
          at the canvas edge while panning, instead of floating over the
          sidebar/header/tab bar. It sits above the Konva stage but below the
          toolbars, and only its children take pointer events. */}
      <div className={styles.overlayLayer}>
        {viewport &&
          textItems.map((item) => {
            const rect = computeOverlayRect(viewport, item)
            if (!rect) return null
            return <TextItemOverlay key={item.id} item={item} rect={rect} />
          })}

        {viewport &&
          postItItems.map((item) => {
            const rect = computeOverlayRect(viewport, item)
            if (!rect) return null
            return <PostItOverlay key={item.id} item={item} rect={rect} />
          })}

        {viewport &&
          todoItems.map((item) => {
            const rect = computeOverlayRect(viewport, item)
            if (!rect) return null
            return (
              <TodoListOverlay
                key={item.id}
                item={item}
                rect={rect}
                onGroupDragEnd={(dx, dy) => handleGroupDragEnd(item.id, dx, dy)}
              />
            )
          })}
      </div>

      <CanvasToolbars sectionId={sectionId} />

      <div className={styles.bottomRight}>
        <ZoomToolbar
          scale={viewport?.transform.scale ?? 1}
          onZoomIn={() => stageRef.current?.zoomBy(1.2)}
          onZoomOut={() => stageRef.current?.zoomBy(1 / 1.2)}
          onReset={() => stageRef.current?.resetZoom()}
        />
      </div>
    </div>
  )
}
