import { useSyncExternalStore } from 'react'
import type { Rect } from './geometry'

// A live registry of every BaseObject's current on-canvas rect, keyed by
// object id. This exists so LineShape can read an attached object's
// boundary every render — including mid-drag, before any commit to the
// board store — which is what makes lines track objects smoothly instead of
// jumping only after a drag ends. BaseObject publishes to this on every
// position/size change (live or committed); it is intentionally NOT part of
// the persisted board store, since it's derived/transient render state.
const rects = new Map<string, Rect>()
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

export function setObjectRect(id: string, rect: Rect): void {
  rects.set(id, rect)
  emit()
}

export function removeObjectRect(id: string): void {
  if (rects.delete(id)) emit()
}

export function getObjectRect(id: string): Rect | undefined {
  return rects.get(id)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Re-renders the calling component whenever ANY object's rect changes.
// Fine-grained enough for our purposes: only components that actually read
// live attachment rects (i.e. LineShape endpoints) use this.
export function useObjectRect(id: string | null): Rect | undefined {
  return useSyncExternalStore(subscribe, () => (id ? rects.get(id) : undefined))
}
