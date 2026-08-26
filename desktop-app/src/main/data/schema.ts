import { z } from 'zod'

// 2: "Home" → "HomeBoard" rename. 3: "Section" → "Board" rename, including
// the persisted field names. 4: a timeline checkpoint's single optional
// `linkedTodo` became a `linkedTodos` array, so a checkpoint can reference
// more than one to-do. See BOARD_MIGRATIONS.
export const CURRENT_SCHEMA_VERSION = 4

export const BoardSchema = z.object({
  id: z.string(),
  name: z.string(),
  isHome: z.boolean().default(false),
  createdAt: z.string(),
  order: z.number()
})
export type Board = z.infer<typeof BoardSchema>

// Tiptap/ProseMirror JSON document — opaque structured content, validated
// loosely. This is what allows true per-character mixed rich-text
// formatting (bold one word, italic another, per-character color/highlight)
// to persist, since Konva can't render mixed inline formatting natively.
export const TiptapContentSchema: z.ZodType<any> = z.any()

const BaseItemFields = {
  id: z.string(),
  boardId: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  zIndex: z.number().default(0),
  // Sidebar-outline grouping ONLY — deliberately has no canvas meaning.
  // Nesting an item under another in the Canvas element list changes how the
  // list is organized; it does not move, parent, or otherwise couple the
  // items on the canvas itself.
  //
  // `parentId` is the containing item's id (null = top level) and `listOrder`
  // orders siblings within that parent. Both `.default()` rather than
  // `.optional()` so boards saved before grouping existed load cleanly with
  // a flat list instead of failing validation — no migration needed.
  parentId: z.string().nullable().default(null),
  listOrder: z.number().default(0),
  createdAt: z.string(),
  updatedAt: z.string()
}

export const TextItemSchema = z.object({
  ...BaseItemFields,
  type: z.literal('text'),
  name: z.string(),
  content: TiptapContentSchema,
  fontFamily: z.string().default('Inter, system-ui, sans-serif'),
  // Base size for the whole card, in px. `.default()` (rather than
  // `.optional()`) means text items saved before this field existed load
  // cleanly with the default instead of failing validation — no migration
  // needed.
  fontSize: z.number().min(8).max(96).default(14)
})
export type TextItem = z.infer<typeof TextItemSchema>

export const PostItColorSchema = z.enum(['yellow', 'blue', 'pink'])
export type PostItColor = z.infer<typeof PostItColorSchema>

export const PostItItemSchema = z.object({
  ...BaseItemFields,
  type: z.literal('postit'),
  name: z.string(),
  text: z.string().default(''),
  color: PostItColorSchema.default('yellow')
})
export type PostItItem = z.infer<typeof PostItItemSchema>

// A small pill/chip on the canvas linking to a Board — the only editable
// thing about it is the board's name (renaming it renames the Board
// record itself, which is also what the sidebar list reflects). Not a
// container; boards and their canvas link pills are the same underlying
// concept with two entry points (sidebar list, or a pill placed on some
// other board's canvas).
export const BoardActivityStatusSchema = z.enum(['red', 'yellow', 'green'])
export type BoardActivityStatus = z.infer<typeof BoardActivityStatusSchema>

export const BoardLinkItemSchema = z.object({
  ...BaseItemFields,
  type: z.literal('board'),
  linkedBoardId: z.string(),
  activityStatus: BoardActivityStatusSchema.default('green')
})
export type BoardLinkItem = z.infer<typeof BoardLinkItemSchema>

// A pill linking to a Timeline — same two-entry-points relationship as a
// board-link pill has with its Board (sidebar list, or a pill on some
// board's canvas). Placing this item is the only way a Timeline is
// created: it auto-creates the Timeline, and deleting either cascades to
// the other. No status dot (that's board-specific); visually distinct from
// BoardLinkNode so the two pill types can't be confused at a glance.
export const TimelineLinkItemSchema = z.object({
  ...BaseItemFields,
  type: z.literal('timeline'),
  linkedTimelineId: z.string()
})
export type TimelineLinkItem = z.infer<typeof TimelineLinkItemSchema>

// A single node in a to-do list's tree — unlimited nesting depth, each node
// can have its own deadline (at most one) and its own children (also
// TodoNodes, recursively). `done` cascades: checking/unchecking a node
// cascades DOWN to every descendant; a node with some-but-not-all children
// checked shows as indeterminate (computed at render time, not stored) and
// checking the LAST unchecked sibling cascades UP to auto-check the parent
// chain (and unchecking any child cascades up to un-check ancestors).
// How often a deadline recurs. A repeating deadline rolls its own date
// forward to the current period and clears `done`, so the item comes back
// unchecked each day/week/month/year.
export const TodoRepeatSchema = z.enum(['daily', 'weekly', 'monthly', 'annually'])
export type TodoRepeat = z.infer<typeof TodoRepeatSchema>

export const TodoDeadlineSchema = z.object({
  id: z.string(),
  date: z.string(), // ISO 8601 date (YYYY-MM-DD, local calendar day)
  // null = one-off deadline. `.default()` rather than `.optional()` so
  // deadlines saved before repeats existed load cleanly as non-repeating.
  repeat: TodoRepeatSchema.nullable().default(null)
})
export type TodoDeadline = z.infer<typeof TodoDeadlineSchema>

export interface TodoNode {
  id: string
  text: string
  done: boolean
  deadline: TodoDeadline | null
  children: TodoNode[]
}

// Input type allows omitted defaulted fields (text/done/deadline/children);
// output (after zod applies defaults) always matches TodoNode exactly.
export type TodoNodeInput = {
  id: string
  text?: string
  done?: boolean
  // `repeat` omitted here (not just optional on TodoDeadline) so older saved
  // deadlines, which predate the field entirely, still parse.
  deadline?: { id: string; date: string; repeat?: TodoRepeat | null } | null
  children?: TodoNodeInput[]
}

export const TodoNodeSchema: z.ZodType<TodoNode, z.ZodTypeDef, TodoNodeInput> = z.lazy(() =>
  z.object({
    id: z.string(),
    text: z.string().default(''),
    done: z.boolean().default(false),
    deadline: TodoDeadlineSchema.nullable().default(null),
    children: z.array(TodoNodeSchema).default([])
  })
)

export const TodoListItemSchema = z.object({
  ...BaseItemFields,
  type: z.literal('todo'),
  name: z.string(),
  children: z.array(TodoNodeSchema).default([])
})
export type TodoListItem = z.infer<typeof TodoListItemSchema>

export const ItemSchema = z.discriminatedUnion('type', [
  TextItemSchema,
  PostItItemSchema,
  BoardLinkItemSchema,
  TimelineLinkItemSchema,
  TodoListItemSchema
])
export type Item = z.infer<typeof ItemSchema>
export type ItemType = Item['type']

export const ConnectorStyleSchema = z.enum(['straight', 'elbow', 'curved'])
export type ConnectorStyle = z.infer<typeof ConnectorStyleSchema>

export const ConnectorSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  fromItemId: z.string(),
  toItemId: z.string(),
  style: ConnectorStyleSchema.default('straight')
})
export type Connector = z.infer<typeof ConnectorSchema>

// One line of the dashboard's daily schedule. `time` is deliberately free
// text, not a parsed time: "09:00", "before 6", and "after standup" are all
// equally valid ways to place something in a day.
export const ManifestoEntrySchema = z.object({
  id: z.string(),
  time: z.string().default(''),
  text: z.string().default(''),
  order: z.number().default(0)
})
export type ManifestoEntry = z.infer<typeof ManifestoEntrySchema>

export const TimelineTodoLinkSchema = z.object({ itemId: z.string(), nodeId: z.string() })
export type TimelineTodoLink = z.infer<typeof TimelineTodoLinkSchema>

// A single node on a timeline's tree: a named, dated marker with any number
// of read-only references to to-do nodes elsewhere (never denormalized —
// resolved for display by walking `items` fresh each time, see
// timelineAggregator.ts / timelineSelectors.ts). `parentId` is null only for
// the auto-created "Start" checkpoint (today's date, no links); every other
// checkpoint names exactly one existing checkpoint in the same timeline as
// its parent, so the whole timeline forms a strict one-parent tree
// (branches allowed, no merges).
export const TimelineCheckpointSchema = z.object({
  id: z.string(),
  timelineId: z.string(),
  name: z.string(),
  date: z.string(), // ISO 8601 date (YYYY-MM-DD, local calendar day)
  parentId: z.string().nullable(),
  linkedTodos: z.array(TimelineTodoLinkSchema).default([]),
  createdAt: z.string()
})
export type TimelineCheckpoint = z.infer<typeof TimelineCheckpointSchema>

export const TimelineSchema = z.object({
  id: z.string(),
  // The board its canvas link item lives on — set once at creation from
  // that item's boardId, same as any other item. Not re-derived from
  // `items` at read time, so a timeline's board stays stable even if its
  // pill is later moved or briefly missing.
  boardId: z.string(),
  name: z.string(),
  order: z.number(),
  createdAt: z.string(),
  checkpoints: z.array(TimelineCheckpointSchema).default([])
})
export type Timeline = z.infer<typeof TimelineSchema>

export const BoardDocumentSchema = z.object({
  schemaVersion: z.number(),
  boards: z.array(BoardSchema),
  items: z.array(ItemSchema).default([]),
  connectors: z.array(ConnectorSchema).default([]),
  // Dashboard "manifesto" — the day's schedule. A flat ordered list (no
  // nesting), each entry pairing a free-text time with what to do then.
  // `.default([])` so boards saved before the dashboard existed load fine.
  manifesto: z.array(ManifestoEntrySchema).default([]),
  // TimelineBoard's timelines — see TimelineSchema. `.default([])` so boards
  // saved before this feature existed load fine with no timelines.
  timelines: z.array(TimelineSchema).default([]),
  // Manual ordering for the dashboard's day to-do list, as an array of
  // to-do node ids in the user's chosen sequence.
  //
  // Kept OUT of the to-do trees themselves: those rows are gathered from
  // to-do items across every board, so "position in the dashboard list" is a
  // dashboard concern, not a property of any one board's tree. Storing it
  // here also means reordering never rewrites board data.
  //
  // Ids that are no longer present are ignored on read, so a deleted to-do
  // can't corrupt the ordering.
  todoOrder: z.array(z.string()).default([])
})
export type BoardDocument = z.infer<typeof BoardDocumentSchema>

export function createEmptyBoardDocument(): BoardDocument {
  const now = new Date().toISOString()
  const homeId = 'home'
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    boards: [{ id: homeId, name: 'HomeBoard', isHome: true, createdAt: now, order: 0 }],
    items: [],
    connectors: [],
    manifesto: [],
    timelines: [],
    todoOrder: []
  }
}

// ---- Settings ----

export const ThemeSchema = z.enum(['dark', 'light'])
export type Theme = z.infer<typeof ThemeSchema>

export const TextSizeSchema = z.enum(['small', 'medium', 'large'])
export type TextSize = z.infer<typeof TextSizeSchema>

export const AiProviderSchema = z.enum(['ollama', 'anthropic', 'openai'])
export type AiProviderName = z.infer<typeof AiProviderSchema>

export const SettingsSchema = z.object({
  schemaVersion: z.number(),
  // Shown in the dashboard's greeting. Editable there; defaults to 'Ahmed'.
  userName: z.string().default('Ahmed'),
  appearance: z.object({
    theme: ThemeSchema.default('dark'),
    textSize: TextSizeSchema.default('medium'),
    zoomLevel: z.number().default(1.0)
  }),
  ai: z.object({
    provider: AiProviderSchema.default('anthropic'),
    anthropic: z.object({
      apiKey: z.string().default(''),
      model: z.string().default('claude-opus-5')
    }),
    openai: z.object({
      apiKey: z.string().default(''),
      model: z.string().default('gpt-4.1')
    }),
    ollama: z.object({
      host: z.string().default('http://localhost:11434'),
      model: z.string().default('llama3.1')
    })
  })
})
export type Settings = z.infer<typeof SettingsSchema>

export function createDefaultSettings(): Settings {
  return SettingsSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appearance: {},
    ai: { anthropic: {}, openai: {}, ollama: {} }
  })
}

// ---- Deadlines (aggregated across all to-do items for Calendar/Alerts) ----

export interface DeadlineRef {
  deadlineId: string
  date: string
  itemId: string
  itemName: string
  boardId: string
  boardName: string
  nodeId: string
  nodeText: string
  done: boolean
  repeat: TodoRepeat | null
}
