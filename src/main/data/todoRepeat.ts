import type { TodoNode, TodoRepeat } from './schema'

// Rolling repeating to-do deadlines forward.
//
// A repeating item is "due again" once its deadline date falls into an
// earlier period than today. Rolling it forward advances the date to the
// current period and clears `done`, so the item reappears unchecked.
//
// Everything here works on plain 'YYYY-MM-DD' strings in the LOCAL calendar,
// never on Date timestamps or UTC. `new Date('2026-08-16')` parses as UTC
// midnight, which is the previous local day anywhere west of UTC — using
// that would roll items over at the wrong moment for most of the world.

export function todayKey(now: Date = new Date()): string {
  return toKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

function toKey(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseKey(key: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(key)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null
  return { y, m, d }
}

// Days in a given month, accounting for leap years.
function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate()
}

// The next occurrence on or after `today`, given the deadline's ORIGINAL
// date (which anchors the recurrence — e.g. a monthly item set to the 31st
// keeps landing on month-end, not drifting to the 28th after February).
export function nextOccurrence(from: string, repeat: TodoRepeat, today: string): string {
  const start = parseKey(from)
  const now = parseKey(today)
  if (!start || !now) return from
  if (from >= today) return from

  switch (repeat) {
    case 'daily':
      return today

    case 'weekly': {
      // Preserve the original weekday: advance whole weeks until we reach or
      // pass today.
      const startDate = new Date(start.y, start.m - 1, start.d)
      const todayDate = new Date(now.y, now.m - 1, now.d)
      const dayMs = 24 * 60 * 60 * 1000
      // Calendar-day difference, immune to DST shifting the hour count.
      const diffDays = Math.round((todayDate.getTime() - startDate.getTime()) / dayMs)
      const weeks = Math.ceil(diffDays / 7)
      const next = new Date(start.y, start.m - 1, start.d + weeks * 7)
      return toKey(next.getFullYear(), next.getMonth() + 1, next.getDate())
    }

    case 'monthly': {
      // Step month by month from the anchor, clamping the day to the target
      // month's length so Jan 31 → Feb 28 → Mar 31 rather than overflowing
      // into the following month.
      let y = now.y
      let m = now.m
      let day = Math.min(start.d, daysInMonth(y, m))
      if (toKey(y, m, day) < today) {
        m += 1
        if (m > 12) {
          m = 1
          y += 1
        }
        day = Math.min(start.d, daysInMonth(y, m))
      }
      return toKey(y, m, day)
    }

    case 'annually': {
      let y = now.y
      let day = Math.min(start.d, daysInMonth(y, start.m))
      if (toKey(y, start.m, day) < today) {
        y += 1
        day = Math.min(start.d, daysInMonth(y, start.m))
      }
      return toKey(y, start.m, day)
    }
  }
}

// Rolls every repeating deadline in a to-do tree that has fallen behind.
// Returns the new tree plus whether anything actually changed, so callers
// can skip a write when there's nothing to do.
export function rollRepeatingDeadlines(
  nodes: TodoNode[],
  today: string
): { nodes: TodoNode[]; changed: boolean } {
  let changed = false

  function walk(list: TodoNode[]): TodoNode[] {
    return list.map((node) => {
      let next = node

      if (node.deadline?.repeat && node.deadline.date < today) {
        const rolled = nextOccurrence(node.deadline.date, node.deadline.repeat, today)
        if (rolled !== node.deadline.date) {
          changed = true
          next = {
            ...next,
            // A new period means the task is outstanding again.
            done: false,
            deadline: { ...node.deadline, date: rolled }
          }
        }
      }

      if (node.children.length > 0) {
        const kids = walk(node.children)
        if (kids !== node.children) next = { ...next, children: kids }
      }
      return next
    })
  }

  const rolledNodes = walk(nodes)
  return { nodes: changed ? rolledNodes : nodes, changed }
}
