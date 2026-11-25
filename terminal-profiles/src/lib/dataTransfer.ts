import type { TerminalProfile } from '../types'
import {
  createProfileId,
  isTerminalProfile,
  sanitizeTerminalProfile,
} from './profiles'

const EXPORT_FORMAT = 'termdesk-terminal-profiles'
const ENCRYPTED_FORMAT = 'termdesk-encrypted-profile-export'
const ITERATIONS = 310_000

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string) {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}

function maskProfiles(profiles: TerminalProfile[]): TerminalProfile[] {
  let number = 0
  return profiles.map((profile) => {
    number += 1
    const clean = sanitizeTerminalProfile(profile)
    if (clean.protocol === 'SSH' || clean.protocol === 'Telnet') {
      clean.connectionDetails.host = `host-${number}.example.invalid`
      clean.connectionDetails.username = 'masked-user'
      if (clean.connectionDetails.keyId) clean.connectionDetails.keyId = 'masked-key-reference'
    } else if (clean.protocol === 'Local Shell') {
      clean.connectionDetails.workingDirectory = '<masked-path>'
    } else {
      clean.connectionDetails.devicePath = '<masked-device>'
    }
    return clean
  })
}

function exportPayload(profiles: TerminalProfile[], maskIdentifiers: boolean) {
  return JSON.stringify({
    format: EXPORT_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    profiles: maskIdentifiers ? maskProfiles(profiles) : profiles.map(sanitizeTerminalProfile),
  }, null, 2)
}

async function deriveEncryptionKey(passphrase: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: asArrayBuffer(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encodeProfileExport(
  profiles: TerminalProfile[],
  options: { maskIdentifiers: boolean; passphrase?: string },
) {
  const payload = exportPayload(profiles, options.maskIdentifiers)
  if (!options.passphrase) return payload
  if (!crypto.subtle) throw new Error('Trình duyệt không hỗ trợ mã hóa Web Crypto.')

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveEncryptionKey(options.passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: asArrayBuffer(iv) },
    key,
    new TextEncoder().encode(payload),
  )
  return JSON.stringify({
    format: ENCRYPTED_FORMAT,
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  }, null, 2)
}

export async function decodeProfileImport(text: string, passphrase = ''): Promise<TerminalProfile[]> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Tệp không phải JSON hợp lệ.')
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Cấu hình JSON không đúng định dạng.')

  const envelope = parsed as Record<string, unknown>
  if (envelope.format === ENCRYPTED_FORMAT) {
    if (!passphrase) throw new Error('Hãy nhập passphrase để giải mã tệp.')
    if (
      envelope.version !== 1 ||
      envelope.algorithm !== 'AES-256-GCM' ||
      envelope.kdf !== 'PBKDF2-SHA-256' ||
      envelope.iterations !== ITERATIONS ||
      typeof envelope.salt !== 'string' ||
      typeof envelope.iv !== 'string' ||
      typeof envelope.ciphertext !== 'string'
    ) {
      throw new Error('Định dạng tệp mã hóa không được hỗ trợ.')
    }
    if (!crypto.subtle) throw new Error('Trình duyệt không hỗ trợ giải mã Web Crypto.')
    try {
      const salt = base64ToBytes(envelope.salt)
      const iv = base64ToBytes(envelope.iv)
      const ciphertext = base64ToBytes(envelope.ciphertext)
      const key = await deriveEncryptionKey(passphrase, salt)
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: asArrayBuffer(iv) }, key, asArrayBuffer(ciphertext))
      return decodeProfileImport(new TextDecoder().decode(plaintext))
    } catch (error) {
      if (error instanceof Error && error.message.includes('không hỗ trợ')) throw error
      throw new Error('Không thể giải mã: passphrase sai hoặc tệp đã bị thay đổi.')
    }
  }

  if (envelope.format !== EXPORT_FORMAT || envelope.version !== 1 || !Array.isArray(envelope.profiles)) {
    throw new Error('Tệp không phải cấu hình Terminal Profiles được hỗ trợ.')
  }
  if (!envelope.profiles.every(isTerminalProfile)) {
    throw new Error('Tệp chứa profile sai định dạng hoặc giao thức không được hỗ trợ.')
  }
  return envelope.profiles.map(sanitizeTerminalProfile)
}

export function parseSshConfig(text: string): TerminalProfile[] {
  const profiles: TerminalProfile[] = []
  const global: Record<string, string> = {}
  const defaults: Record<string, string> = {}
  let current: { alias: string; settings: Record<string, string> } | null = null
  let inMatchSection = false

  const saveCurrent = () => {
    if (!current) return
    const { alias, settings } = current
    if (alias === '*') {
      Object.assign(defaults, settings)
      return
    }
    if (alias.startsWith('!') || alias.includes('*') || alias.includes('?')) return
    const host = settings.hostname || alias
    if (!host || host.startsWith('!') || host.includes('*')) return
    const parsedPort = Number(settings.port || global.port || 22)
    const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 22
    const identity = settings.identityfile || global.identityfile
    const profile: TerminalProfile = {
      id: createProfileId(),
      name: alias,
      group: 'SSH Config',
      icon: 'Server',
      protocol: 'SSH',
      connectionDetails: {
        host,
        port,
        username: settings.user || global.user || '',
        authType: identity ? 'key' : 'agent',
        ...(identity ? { keyId: identity } : {}),
      },
      colorScheme: 'Catppuccin Mocha',
      tags: ['ssh-config'],
      isFavorite: false,
      initialCommand: '',
      updatedAt: new Date().toISOString(),
    }
    profiles.push(profile)
  }

  for (const sourceLine of text.split(/\r?\n/)) {
    const line = sourceLine.replace(/\s+#.*$/, '').trim()
    if (!line) continue
    const separator = line.search(/\s|=/)
    const keyword = (separator < 0 ? line : line.slice(0, separator)).toLocaleLowerCase()
    const rawValue = separator < 0 ? '' : line.slice(separator).replace(/^\s*=?\s*/, '').trim()
    const value = rawValue.replace(/^(['"])(.*)\1$/, '$2')
    if (keyword === 'host') {
      saveCurrent()
      const alias = value.split(/\s+/)[0] ?? ''
      inMatchSection = false
      current = { alias, settings: { ...global, ...defaults } }
      continue
    }
    if (keyword === 'match') {
      saveCurrent()
      current = null
      inMatchSection = true
      continue
    }
    if (keyword === 'include') continue
    if (!['hostname', 'user', 'port', 'identityfile'].includes(keyword)) continue
    if (current) current.settings[keyword] = value
    else if (!inMatchSection) global[keyword] = value
  }
  saveCurrent()
  return profiles
}

export function downloadJson(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
