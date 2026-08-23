import { useMemo } from 'react'
import { useBoardStore } from '@renderer/state/boardStore'
import { selectCheckpointRefs, type CheckpointRef } from '@renderer/state/timelineSelectors'

// Live board-wide timeline checkpoints, derived from `timelines` on every
// render rather than fetched and cached — same reasoning as useDeadlines.
export function useCheckpointRefs(): CheckpointRef[] {
  const timelines = useBoardStore((s) => s.timelines)
  return useMemo(() => selectCheckpointRefs(timelines), [timelines])
}
