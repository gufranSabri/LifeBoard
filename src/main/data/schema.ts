import { z } from 'zod'

export const CURRENT_SCHEMA_VERSION = 1

export const SectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  isHome: z.boolean().default(false),
  createdAt: z.string(),
  order: z.number()
})
export type Section = z.infer<typeof SectionSchema>

export const BoardDocumentSchema = z.object({
  schemaVersion: z.number(),
  sections: z.array(SectionSchema)
})
export type BoardDocument = z.infer<typeof BoardDocumentSchema>

export function createEmptyBoardDocument(): BoardDocument {
  const now = new Date().toISOString()
  const homeId = 'home'
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    sections: [{ id: homeId, name: 'Home', isHome: true, createdAt: now, order: 0 }]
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
