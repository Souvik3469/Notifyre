import { Notifyre } from './notifyre'
import { HttpClient } from './http'

jest.mock('./http')

describe('Notifyre', () => {
  let requestMock: jest.Mock

  beforeEach(() => {
    requestMock = jest.fn().mockResolvedValue({})
    ;(HttpClient as jest.Mock).mockImplementation(() => ({ request: requestMock }))
  })

  it('constructs an HttpClient with the given apiKey and default baseUrl', () => {
    // eslint-disable-next-line no-new
    new Notifyre('nfy_test_x')
    expect(HttpClient).toHaveBeenCalledWith({
      baseUrl: 'https://api.notifyre.dev/v1',
      apiKey: 'nfy_test_x',
    })
  })

  it('allows overriding baseUrl (e.g. for local dev)', () => {
    // eslint-disable-next-line no-new
    new Notifyre('nfy_test_x', { baseUrl: 'http://localhost:3001/v1' })
    expect(HttpClient).toHaveBeenCalledWith({
      baseUrl: 'http://localhost:3001/v1',
      apiKey: 'nfy_test_x',
    })
  })

  it('notifications.send POSTs to notifications', async () => {
    const client = new Notifyre('k')
    await client.notifications.send({ userId: 'u', type: 't', idempotencyKey: 'i', data: {} })
    expect(requestMock).toHaveBeenCalledWith('POST', 'notifications', {
      body: { userId: 'u', type: 't', idempotencyKey: 'i', data: {} },
    })
  })

  it('notifications.send passes scheduledAt through when given', async () => {
    const client = new Notifyre('k')
    await client.notifications.send({
      userId: 'u',
      type: 't',
      idempotencyKey: 'i',
      data: {},
      scheduledAt: '2024-03-28T15:00:00.000Z',
    })
    expect(requestMock).toHaveBeenCalledWith('POST', 'notifications', {
      body: {
        userId: 'u',
        type: 't',
        idempotencyKey: 'i',
        data: {},
        scheduledAt: '2024-03-28T15:00:00.000Z',
      },
    })
  })

  it('notifications.get fetches by id', async () => {
    const client = new Notifyre('k')
    await client.notifications.get('notif_1')
    expect(requestMock).toHaveBeenCalledWith('GET', 'notifications/notif_1')
  })

  it('templates.update PUTs partial fields', async () => {
    const client = new Notifyre('k')
    await client.templates.update('tmpl_1', { email: { subject: 'New' } })
    expect(requestMock).toHaveBeenCalledWith('PUT', 'templates/tmpl_1', {
      body: { email: { subject: 'New' } },
    })
  })

  it('templates.delete DELETEs by id', async () => {
    const client = new Notifyre('k')
    await client.templates.delete('tmpl_1')
    expect(requestMock).toHaveBeenCalledWith('DELETE', 'templates/tmpl_1')
  })

  it('preferences.set wraps the array in a {preferences} body', async () => {
    const client = new Notifyre('k')
    await client.preferences.set('usr_1', [{ notificationType: '*', channel: 'sms', enabled: false }])
    expect(requestMock).toHaveBeenCalledWith('PUT', 'preferences/usr_1', {
      body: { preferences: [{ notificationType: '*', channel: 'sms', enabled: false }] },
    })
  })

  it('projects.getCurrent fetches the project for the current API key', async () => {
    const client = new Notifyre('k')
    await client.projects.getCurrent()
    expect(requestMock).toHaveBeenCalledWith('GET', 'projects/me')
  })

  it('projects.rename PATCHes the project name', async () => {
    const client = new Notifyre('k')
    await client.projects.rename('proj_1', 'New Name')
    expect(requestMock).toHaveBeenCalledWith('PATCH', 'projects/proj_1', {
      body: { name: 'New Name' },
    })
  })

  it('apiKeys.create scopes to the given projectId', async () => {
    const client = new Notifyre('k')
    await client.apiKeys.create('proj_1', 'CI Key')
    expect(requestMock).toHaveBeenCalledWith('POST', 'projects/proj_1/api-keys', {
      body: { name: 'CI Key' },
    })
  })

  it('apiKeys.revoke DELETEs the specific key under the project', async () => {
    const client = new Notifyre('k')
    await client.apiKeys.revoke('proj_1', 'key_1')
    expect(requestMock).toHaveBeenCalledWith('DELETE', 'projects/proj_1/api-keys/key_1')
  })

  it('widget.mintToken POSTs the userId', async () => {
    const client = new Notifyre('k')
    await client.widget.mintToken('usr_1')
    expect(requestMock).toHaveBeenCalledWith('POST', 'widget/token', { body: { userId: 'usr_1' } })
  })

  it('analytics.overview passes query params through, empty object by default', async () => {
    const client = new Notifyre('k')
    await client.analytics.overview()
    expect(requestMock).toHaveBeenCalledWith('GET', 'analytics/overview', { query: {} })
  })

  it('analytics.timeseries passes granularity through', async () => {
    const client = new Notifyre('k')
    await client.analytics.timeseries({ granularity: 'hour' })
    expect(requestMock).toHaveBeenCalledWith('GET', 'analytics/timeseries', {
      query: { granularity: 'hour' },
    })
  })

  it('createProject is a static call requiring no apiKey', async () => {
    await Notifyre.createProject({ name: 'P', ownerEmail: 'a@b.com' })
    expect(HttpClient).toHaveBeenCalledWith({ baseUrl: 'https://api.notifyre.dev/v1', apiKey: undefined })
    expect(requestMock).toHaveBeenCalledWith('POST', 'projects', {
      body: { name: 'P', ownerEmail: 'a@b.com' },
    })
  })
})
