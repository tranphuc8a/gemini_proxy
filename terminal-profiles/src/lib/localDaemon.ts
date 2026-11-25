export function parseLoopbackWebSocketUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
    if (
      !['ws:', 'wss:'].includes(url.protocol) ||
      !isLoopback ||
      url.pathname !== '/terminal' ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) return null
    return url.toString()
  } catch {
    return null
  }
}

export function isPairingToken(value: string) {
  return /^[a-f0-9]{64}$/i.test(value.trim())
}
