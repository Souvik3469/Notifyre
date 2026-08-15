import { connectSocket, emitMarkRead } from './socket'

const onHandlers: Record<string, (payload: unknown) => void> = {}
const mockSocket = {
  on: jest.fn((event: string, handler: (payload: unknown) => void) => {
    onHandlers[event] = handler
  }),
  emit: jest.fn(),
}
const ioMock = jest.fn(() => mockSocket)

jest.mock('socket.io-client', () => ({
  io: (...args: unknown[]) => ioMock(...args),
}))

describe('connectSocket', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    for (const key of Object.keys(onHandlers)) delete onHandlers[key]
  })

  it('connects to the /widget namespace with the token in handshake auth', () => {
    connectSocket('http://localhost:3001', 'jwt-token', {
      onNotification: jest.fn(),
      onReadAck: jest.fn(),
    })

    expect(ioMock).toHaveBeenCalledWith('http://localhost:3001/widget', { auth: { token: 'jwt-token' } })
  })

  it('defaults to the production wsUrl when none is given', () => {
    connectSocket(undefined, 'jwt-token', { onNotification: jest.fn(), onReadAck: jest.fn() })

    expect(ioMock).toHaveBeenCalledWith('https://api.notifyre.dev/widget', { auth: { token: 'jwt-token' } })
  })

  it('forwards a "notification" event to onNotification', () => {
    const onNotification = jest.fn()
    connectSocket('http://localhost:3001', 't', { onNotification, onReadAck: jest.fn() })

    const event = { id: 'n1', type: 't', title: 'Hi', body: 'b', createdAt: '2024-01-01' }
    onHandlers['notification']?.(event)

    expect(onNotification).toHaveBeenCalledWith(event)
  })

  it('forwards a "notification.read" event to onReadAck with just the id', () => {
    const onReadAck = jest.fn()
    connectSocket('http://localhost:3001', 't', { onNotification: jest.fn(), onReadAck })

    onHandlers['notification.read']?.({ notificationId: 'n1' })

    expect(onReadAck).toHaveBeenCalledWith('n1')
  })
})

describe('emitMarkRead', () => {
  it('emits mark_read with the notificationId', () => {
    emitMarkRead(mockSocket as never, 'n1')
    expect(mockSocket.emit).toHaveBeenCalledWith('mark_read', { notificationId: 'n1' })
  })
})
