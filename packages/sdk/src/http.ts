export interface NotifyreApiErrorDetail {
  field: string
  message: string
}

export class NotifyreApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: NotifyreApiErrorDetail[],
  ) {
    super(message)
    this.name = 'NotifyreApiError'
  }
}

export interface HttpClientOptions {
  baseUrl: string
  apiKey?: string
}

const MAX_ATTEMPTS = 3
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])
const BASE_BACKOFF_MS = 300

// `new URL(path, base)` silently drops the base's own path segment when `path`
// starts with "/" (WHATWG relative-resolution rules, not simple concatenation) —
// build the full URL as a string first to avoid that.
function buildUrl(baseUrl: string, path: string, query?: object): string {
  const base = baseUrl.replace(/\/+$/, '')
  const cleanPath = path.replace(/^\/+/, '')
  const url = new URL(`${base}/${cleanPath}`)

  if (query) {
    // `object` (not Record<string, ...>) so any named query-params interface can be passed
    // in directly — a sealed interface has no index signature and isn't structurally
    // assignable to a Record-typed parameter, even when every property's value type matches.
    for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
  }

  return url.toString()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class HttpClient {
  constructor(private readonly options: HttpClientOptions) {}

  async request<T>(
    method: string,
    path: string,
    opts: { body?: unknown; query?: object } = {},
  ): Promise<T> {
    const url = buildUrl(this.options.baseUrl, path, opts.query)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      let response: Response
      try {
        response = await fetch(url, {
          method,
          headers,
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        })
      } catch (networkError) {
        if (attempt >= MAX_ATTEMPTS) throw networkError
        await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1))
        continue
      }

      if (response.ok) {
        if (response.status === 204) return undefined as T
        return (await response.json()) as T
      }

      if (RETRYABLE_STATUS.has(response.status) && attempt < MAX_ATTEMPTS) {
        await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1))
        continue
      }

      const payload = (await response.json().catch(() => null)) as {
        error?: { code: string; message: string; details?: NotifyreApiErrorDetail[] }
      } | null
      throw new NotifyreApiError(
        response.status,
        payload?.error?.code ?? 'UNKNOWN_ERROR',
        payload?.error?.message ?? `Request failed with status ${response.status}`,
        payload?.error?.details,
      )
    }

    // Unreachable — the loop always throws or returns before exhausting MAX_ATTEMPTS silently.
    throw new NotifyreApiError(0, 'UNKNOWN_ERROR', 'Request failed after all retry attempts')
  }
}
