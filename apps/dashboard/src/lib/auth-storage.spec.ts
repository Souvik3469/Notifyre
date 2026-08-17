import { getStoredAuth, setStoredAuth, clearStoredAuth } from './auth-storage'

describe('auth-storage', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('returns null when nothing has been stored', () => {
    expect(getStoredAuth()).toBeNull()
  })

  it('round-trips a stored auth object', () => {
    setStoredAuth({ apiKey: 'nfy_test_x', projectId: 'proj_1', projectName: 'My Project' })
    expect(getStoredAuth()).toEqual({
      apiKey: 'nfy_test_x',
      projectId: 'proj_1',
      projectName: 'My Project',
    })
  })

  it('stores under the notifyre.auth localStorage key specifically', () => {
    setStoredAuth({ apiKey: 'nfy_test_x' })
    expect(localStorage.getItem('notifyre.auth')).toBe(JSON.stringify({ apiKey: 'nfy_test_x' }))
  })

  it('clearStoredAuth removes the stored value', () => {
    setStoredAuth({ apiKey: 'nfy_test_x' })
    clearStoredAuth()
    expect(getStoredAuth()).toBeNull()
  })

  it('returns null instead of throwing when the stored value is malformed JSON', () => {
    localStorage.setItem('notifyre.auth', 'not valid json{')
    expect(getStoredAuth()).toBeNull()
  })
})
