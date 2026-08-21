import { getErrorMessage } from './error-message'

describe('getErrorMessage', () => {
  it('returns the API error message when the axios error has a structured error body', () => {
    const error = {
      isAxiosError: true,
      message: 'Request failed with status code 400',
      response: { data: { error: { code: 'VALIDATION_ERROR', message: 'name is required' } } },
    }
    expect(getErrorMessage(error)).toBe('name is required')
  })

  it('falls back to the axios error message when there is no response at all (network error)', () => {
    const error = { isAxiosError: true, message: 'Network Error', response: undefined }
    expect(getErrorMessage(error)).toBe('Network Error')
  })

  it('falls back to the axios error message when response.data has no error field', () => {
    const error = { isAxiosError: true, message: 'Request failed', response: { data: {} } }
    expect(getErrorMessage(error)).toBe('Request failed')
  })

  it('returns a plain Error instance message', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom')
  })

  it('returns a generic message for a completely unknown thrown value', () => {
    expect(getErrorMessage('just a string')).toBe('Something went wrong')
    expect(getErrorMessage(null)).toBe('Something went wrong')
    expect(getErrorMessage(undefined)).toBe('Something went wrong')
  })
})
