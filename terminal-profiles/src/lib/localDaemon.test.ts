import { describe, expect, it } from 'vitest'
import { isPairingToken, parseLoopbackWebSocketUrl } from './localDaemon'

describe('local daemon configuration validation', () => {
  it('accepts only loopback WebSocket URLs at the terminal endpoint', () => {
    expect(parseLoopbackWebSocketUrl('ws://127.0.0.1:46820/terminal')).toBe('ws://127.0.0.1:46820/terminal')
    expect(parseLoopbackWebSocketUrl('wss://localhost/terminal')).toBe('wss://localhost/terminal')
    expect(parseLoopbackWebSocketUrl('ws://[::1]:46820/terminal')).toBe('ws://[::1]:46820/terminal')
    expect(parseLoopbackWebSocketUrl('ws://example.com:46820/terminal')).toBeNull()
    expect(parseLoopbackWebSocketUrl('ws://127.0.0.1:46820/other')).toBeNull()
    expect(parseLoopbackWebSocketUrl('ws://127.0.0.1:46820/terminal?token=secret')).toBeNull()
    expect(parseLoopbackWebSocketUrl('http://127.0.0.1:46820/terminal')).toBeNull()
  })

  it('accepts only 32-byte hexadecimal pairing tokens', () => {
    expect(isPairingToken('a'.repeat(64))).toBe(true)
    expect(isPairingToken('a'.repeat(63))).toBe(false)
    expect(isPairingToken('z'.repeat(64))).toBe(false)
  })
})
