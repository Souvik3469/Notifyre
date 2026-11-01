import { loadConfig } from './config'

test('returns config when both variables are set', () => {
  const c = loadConfig({ NOTIFYRE_API_KEY: 'nfy_test_abc', NOTIFYRE_BASE_URL: 'http://localhost:3001/v1' })
  expect(c).toEqual({ apiKey: 'nfy_test_abc', baseUrl: 'http://localhost:3001/v1' })
})

test('throws naming the missing variable', () => {
  expect(() => loadConfig({ NOTIFYRE_BASE_URL: 'http://localhost:3001/v1' })).toThrow(/NOTIFYRE_API_KEY/)
})

test('throws when base url is missing, without defaulting', () => {
  expect(() => loadConfig({ NOTIFYRE_API_KEY: 'nfy_test_abc' })).toThrow(/NOTIFYRE_BASE_URL/)
})

test('rejects an api key with an unrecognised prefix', () => {
  expect(() => loadConfig({ NOTIFYRE_API_KEY: 'sk_live_abc', NOTIFYRE_BASE_URL: 'http://x/v1' })).toThrow(
    /nfy_live_|nfy_test_/,
  )
})

test('rejects a base url that is not an absolute URL', () => {
  expect(() => loadConfig({ NOTIFYRE_API_KEY: 'nfy_test_abc', NOTIFYRE_BASE_URL: 'not a url' })).toThrow(
    /NOTIFYRE_BASE_URL/,
  )
})

test('error messages never contain the key value', () => {
  expect.assertions(1)
  try {
    loadConfig({ NOTIFYRE_API_KEY: 'nfy_live_SECRETVALUE', NOTIFYRE_BASE_URL: 'not a url' })
  } catch (e) {
    expect((e as Error).message).not.toContain('SECRETVALUE')
  }
})
