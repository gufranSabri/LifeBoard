import { useMemo } from 'react'
import { useBoardStore, type DeadlineRef } from '@renderer/state/boardStore'
import { selectDeadlines } from '@renderer/state/deadlineSelector'

// Live board-wide deadlines, derived from items + sections on every render
// rather than fetched and cached.
//
// Use this anywhere a to-do's deadline or `done` state is displayed: it stays
// in sync with canvas edits automatically, which a fetched snapshot did not.
export function useDeadlines(): DeadlineRef[] {
  const items = useBoardStore((s) => s.items)
  const sections = useBoardStore((s) => s.sections)
  return useMemo(() => selectDeadlines(items, sections), [items, sections])
}
