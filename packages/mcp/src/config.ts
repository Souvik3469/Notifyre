import { z } from 'zod'

export interface McpConfig {
  apiKey: string
  baseUrl: string
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigError'
  }
}

const ConfigSchema = z.object({
  NOTIFYRE_API_KEY: z
    .string({ error: 'NOTIFYRE_API_KEY is required: set it to a project API key (nfy_live_... or nfy_test_...)' })
    .regex(/^nfy_(live|test)_/, {
      error: 'NOTIFYRE_API_KEY must start with nfy_live_ or nfy_test_',
    }),
  NOTIFYRE_BASE_URL: z
    .string({ error: 'NOTIFYRE_BASE_URL is required: set it to the API base URL, e.g. http://localhost:3001/v1' })
    .refine((v) => URL.canParse(v), {
      error: 'NOTIFYRE_BASE_URL must be an absolute URL, e.g. http://localhost:3001/v1',
    }),
})

export function loadConfig(env: NodeJS.ProcessEnv): McpConfig {
  const result = ConfigSchema.safeParse(env)
  if (!result.success) {
    // Messages are authored above and never interpolate a value, so the key cannot leak.
    throw new ConfigError(result.error.issues.map((i) => i.message).join('; '))
  }
  return { apiKey: result.data.NOTIFYRE_API_KEY, baseUrl: result.data.NOTIFYRE_BASE_URL }
}
