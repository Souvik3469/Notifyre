import { NotifyreApiError } from '@notifyre/sdk'
import { describeError, toolError } from './errors'

const ctx = { tool: 'get_notification' }
const send = { tool: 'send_notification', isSend: true }

describe('describeError', () => {
  test('VALIDATION_ERROR lists each field and says fix and retry', () => {
    const e = new NotifyreApiError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { field: 'userId', message: 'must be a string' },
      { field: 'type', message: 'should not be empty' },
    ])
    const text = describeError(e, ctx)
    expect(text).toContain('userId: must be a string')
    expect(text).toContain('type: should not be empty')
    expect(text).toMatch(/fix .*retry/i)
  })

  test('UNAUTHORIZED points at NOTIFYRE_API_KEY and says do not retry', () => {
    const text = describeError(new NotifyreApiError(401, 'UNAUTHORIZED', 'Bad key'), ctx)
    expect(text).toContain('NOTIFYRE_API_KEY')
    expect(text).toMatch(/do not retry/i)
  })

  test('FORBIDDEN says key lacks access and is not retryable', () => {
    const text = describeError(new NotifyreApiError(403, 'FORBIDDEN', 'No'), ctx)
    expect(text).toMatch(/does not have access|lacks access/i)
    expect(text).toMatch(/not retryable/i)
  })

  test('404 states the other-project possibility', () => {
    const e = new NotifyreApiError(404, 'NOT_FOUND', 'Not found')
    expect(describeError(e, ctx)).toMatch(/another project|different project/i)
    expect(describeError(e, ctx)).toMatch(/fail again/i)
  })

  test('404 on get_notification suggests list_notifications only', () => {
    const e = new NotifyreApiError(404, 'NOT_FOUND', 'Not found')
    const text = describeError(e, ctx)
    expect(text).toContain('Call list_notifications to find valid notification ids.')
    expect(text).not.toContain('list_templates')
  })

  test('404 on get_template suggests list_templates only', () => {
    const e = new NotifyreApiError(404, 'NOT_FOUND', 'Not found')
    const text = describeError(e, { tool: 'get_template' })
    expect(text).toContain('Call list_templates to find valid template ids.')
    expect(text).not.toContain('list_notifications')
  })

  test('404 on send_notification carries no list hint', () => {
    const e = new NotifyreApiError(404, 'NOT_FOUND', 'Not found')
    const text = describeError(e, send)
    expect(text).not.toContain('list_notifications')
    expect(text).not.toContain('list_templates')
    expect(text).toMatch(/another project/i)
  })

  test('no-channels 422 forbids re-enabling preferences', () => {
    const e = new NotifyreApiError(422, 'UNPROCESSABLE', 'No channels enabled for this user')
    const text = describeError(e, send)
    expect(text).toMatch(/opted out|no channels/i)
    expect(text).toMatch(/do not.*update_user_preferences/i)
    expect(text).toMatch(/terminal|not retryable/i)
  })

  test('template-not-found 422 is recoverable and points at list_templates', () => {
    const e = new NotifyreApiError(422, 'UNPROCESSABLE', 'Template not found')
    const text = describeError(e, { tool: 'send_notification' })
    expect(text).toMatch(/list_templates/)
    expect(text).toMatch(/templateId/)
    expect(text).not.toMatch(/do not.*update_user_preferences/i)
    expect(text).toMatch(/recoverable/i)
    expect(text).not.toMatch(/terminal|not retryable/i)
  })

  test('CONFLICT includes the server message', () => {
    const text = describeError(new NotifyreApiError(409, 'CONFLICT', 'Template is in use'), ctx)
    expect(text).toContain('Template is in use')
    expect(text).toMatch(/fail again/i)
  })

  test('RATE_LIMITED says 100/min, already retried, wait', () => {
    const text = describeError(new NotifyreApiError(429, 'RATE_LIMITED', 'Too many'), ctx)
    expect(text).toContain('100')
    expect(text).toMatch(/attempted 3 times/i)
    expect(text).not.toMatch(/already retried/i)
    expect(text).toMatch(/wait/i)
  })

  test('INTERNAL_ERROR says server-side, retried 3 times, not fixable by parameters', () => {
    const text = describeError(new NotifyreApiError(500, 'INTERNAL_ERROR', 'boom'), ctx)
    expect(text).toMatch(/server-side/i)
    expect(text).toMatch(/attempted 3 times/)
    expect(text).not.toMatch(/retried 3 times/i)
    expect(text).toMatch(/changing (the )?parameters/i)
  })

  test('UNKNOWN_ERROR says outcome unknown and applies the send caveat', () => {
    const e = new NotifyreApiError(0, 'UNKNOWN_ERROR', 'weird')
    expect(describeError(e, ctx)).toMatch(/unknown/i)
    expect(describeError(e, ctx)).toMatch(/retrying may succeed/i)
    const text = describeError(e, send)
    expect(text).toMatch(/may or may not have been accepted/i)
    expect(text).toMatch(/idempotency key/i)
    expect(text).not.toMatch(/outcome is unknown/i)
    expect(text).toMatch(/^The Notifyre API returned an error that could not be interpreted\. The outcome of this attempt is uncertain/)
  })

  test('413 UNKNOWN_ERROR on a send is a definite rejection, not an uncertain outcome', () => {
    const e = new NotifyreApiError(413, 'UNKNOWN_ERROR', 'request entity too large')
    const text = describeError(e, send)
    expect(text).not.toMatch(/may or may not/i)
    expect(text).not.toMatch(/safe to retry/i)
    expect(text).toContain('413')
    expect(text).toContain('request entity too large')
    expect(text).toMatch(/rejected and not processed/i)
    expect(text).toMatch(/do not retry it unchanged/i)
  })

  test('unrecognized 4xx code gets the rejected-not-processed message', () => {
    const e = new NotifyreApiError(409, 'DUPLICATE', 'Template name exists nfy_live_Kk7')
    const text = describeError(e, ctx)
    expect(text).toMatch(/rejected and not processed/i)
    expect(text).toContain('409')
    expect(text).toContain('Template name exists')
    expect(text).not.toContain('Kk7')
    expect(text).toMatch(/do not retry it unchanged/i)
  })

  test('status 0 UNKNOWN_ERROR on a send keeps the uncertain-outcome caveat, stated once', () => {
    const text = describeError(new NotifyreApiError(0, 'UNKNOWN_ERROR', 'x'), send)
    expect(text).not.toMatch(/outcome is unknown/i)
    expect(text).toMatch(/outcome of this attempt is uncertain/i)
    expect(text).toMatch(/may or may not have been accepted/i)
  })

  test('status 0 UNKNOWN_ERROR on a read still says the outcome is unknown', () => {
    expect(describeError(new NotifyreApiError(0, 'UNKNOWN_ERROR', 'x'), ctx)).toBe(
      'The Notifyre API returned an error that could not be interpreted, so the outcome is unknown. Retrying may succeed.',
    )
  })

  test('send INTERNAL_ERROR without an explicit key: uncertain outcome, identical retry safe, no 24h caveat', () => {
    const text = describeError(new NotifyreApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred'), send)
    expect(text).toMatch(/outcome of this attempt is uncertain/i)
    expect(text).toMatch(/may or may not have been accepted/i)
    expect(text).toMatch(/identical retry .*is safe/i)
    expect(text).toMatch(/idempotency key deduplicates/i)
    expect(text).not.toMatch(/24 hours/)
    expect(text).not.toMatch(/retry later/i)
  })

  test('send INTERNAL_ERROR with an explicit key: at most one retry and the 24-hour caveat', () => {
    const text = describeError(new NotifyreApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred'), {
      ...send,
      explicitIdempotencyKey: true,
    })
    expect(text).toMatch(/outcome of this attempt is uncertain/i)
    expect(text).toMatch(/more than 24 hours ago/)
    expect(text).toMatch(/rejects it on every attempt/)
    expect(text).toMatch(/retry at most once/i)
    expect(text).toMatch(/stop and report/i)
    expect(text).toMatch(/new key only if this is genuinely a different notification/i)
    expect(text).not.toMatch(/retry later/i)
  })

  test('send UNKNOWN_ERROR >=500 with an explicit key carries the same 24-hour caveat', () => {
    const text = describeError(new NotifyreApiError(502, 'UNKNOWN_ERROR', 'bad gateway'), {
      ...send,
      explicitIdempotencyKey: true,
    })
    expect(text).toMatch(/outcome of this attempt is uncertain/i)
    expect(text).not.toMatch(/outcome is unknown/i)
    expect(text).toMatch(/retry at most once/i)
    expect(text).toMatch(/24 hours/)
  })

  test('non-send INTERNAL_ERROR text is unchanged', () => {
    expect(describeError(new NotifyreApiError(500, 'INTERNAL_ERROR', 'boom'), ctx)).toBe(
      'The Notifyre API failed with a server-side error. The request was attempted 3 times. ' +
        'This is not fixable by changing parameters; retry later, and if it persists tell the user ' +
        'the service is having problems.',
    )
  })

  test('network error on send: an identical same-day retry is safe, and nothing overclaims', () => {
    const text = describeError(new TypeError('fetch failed'), send)
    expect(text).toMatch(/unreachable/i)
    expect(text).toMatch(/may or may not have been delivered/i)
    expect(text).toMatch(/exactly the same arguments/i)
    expect(text).toMatch(/same UTC day/i)
    expect(text).toMatch(/is safe/i)
    expect(text).toMatch(/idempotency key/i)
    expect(text).toMatch(/different arguments|reworded/i)
    expect(text).not.toMatch(/cannot send it twice/i)
  })

  test('network error on a non-send tool omits the delivery caveat', () => {
    const text = describeError(new Error('timeout'), ctx)
    expect(text).toMatch(/unreachable/i)
    expect(text).not.toMatch(/delivered/i)
    expect(text).toMatch(/retrying later is safe/i)
  })

  test('never leaks an api key present in the underlying message', () => {
    const e = new NotifyreApiError(401, 'UNAUTHORIZED', 'Invalid key nfy_live_SECRET')
    expect(describeError(e, ctx)).not.toContain('nfy_live_SECRET')
  })

  test('redacts keys in conflict, validation and network messages too', () => {
    const c = new NotifyreApiError(409, 'CONFLICT', 'dup nfy_test_abc123')
    expect(describeError(c, ctx)).not.toContain('abc123')
    const v = new NotifyreApiError(400, 'VALIDATION_ERROR', 'x', [
      { field: 'f', message: 'bad nfy_live_Zz9' },
    ])
    expect(describeError(v, ctx)).not.toContain('Zz9')
    expect(describeError(new Error('conn nfy_live_Qq1'), ctx)).not.toContain('Qq1')
  })
})

describe('toolError', () => {
  test('wraps the description as an isError tool result', () => {
    const r = toolError(new NotifyreApiError(401, 'UNAUTHORIZED', 'x'), ctx)
    expect(r.isError).toBe(true)
    expect(r.content).toHaveLength(1)
    expect(r.content[0]).toEqual({ type: 'text', text: describeError(new NotifyreApiError(401, 'UNAUTHORIZED', 'x'), ctx) })
  })
})
