import { HttpClient, NotifyreApiError } from './http'

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response
}

describe('HttpClient', () => {
  let fetchMock: jest.Mock

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock as unknown as typeof fetch
  })

  it('builds the URL correctly even though the path has a leading slash', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await client.request('GET', '/notifications')

    const calledUrl = fetchMock.mock.calls[0][0] as string
    expect(calledUrl).toBe('http://localhost:3001/v1/notifications')
  })

  it('attaches query params, skipping undefined values', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await client.request('GET', 'notifications', { query: { userId: 'usr_1', type: undefined } })

    const calledUrl = fetchMock.mock.calls[0][0] as string
    expect(calledUrl).toBe('http://localhost:3001/v1/notifications?userId=usr_1')
  })

  it('sends the Authorization header when an apiKey is configured', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1', apiKey: 'nfy_test_x' })

    await client.request('GET', 'notifications')

    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer nfy_test_x')
  })

  it('returns undefined for a 204 response without attempting to parse a body', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 } as Response)
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1', apiKey: 'k' })

    await expect(client.request('DELETE', 'templates/tmpl_1')).resolves.toBeUndefined()
  })

  it('throws a NotifyreApiError with the server error code/message on a 4xx, no retry', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { error: { code: 'VALIDATION_ERROR', message: 'idempotencyKey is required' } }),
    )
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await expect(client.request('POST', 'notifications', { body: {} })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'idempotencyKey is required',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('surfaces field-level details from a validation error', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'idempotencyKey should not be empty',
          details: [{ field: 'idempotencyKey', message: 'idempotencyKey should not be empty' }],
        },
      }),
    )
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await expect(client.request('POST', 'notifications', { body: {} })).rejects.toMatchObject({
      details: [{ field: 'idempotencyKey', message: 'idempotencyKey should not be empty' }],
    })
  })

  it('retries on a 500 and succeeds if a later attempt returns 200', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: 'oops' } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    const result = await client.request('GET', 'notifications')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retries on 429', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(429, { error: { code: 'RATE_LIMITED', message: 'slow down' } }))
      .mockResolvedValueOnce(jsonResponse(200, {}))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await client.request('GET', 'notifications')

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after 3 attempts and throws the last error', async () => {
    fetchMock.mockResolvedValue(jsonResponse(503, { error: { code: 'UNAVAILABLE', message: 'down' } }))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await expect(client.request('GET', 'notifications')).rejects.toMatchObject({ status: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('retries on a network error (fetch itself rejecting) and succeeds after recovery', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    const result = await client.request('GET', 'notifications')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('falls back to a generic message when the error body cannot be parsed', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.reject(new Error('not json')),
    } as unknown as Response)
    const client = new HttpClient({ baseUrl: 'http://localhost:3001/v1' })

    await expect(client.request('GET', 'notifications')).rejects.toMatchObject({
      status: 400,
      code: 'UNKNOWN_ERROR',
    })
  })
})

describe('NotifyreApiError', () => {
  it('carries status/code/message', () => {
    const error = new NotifyreApiError(404, 'NOT_FOUND', 'Notification not found')
    expect(error.status).toBe(404)
    expect(error.code).toBe('NOT_FOUND')
    expect(error.message).toBe('Notification not found')
    expect(error.name).toBe('NotifyreApiError')
  })
})
