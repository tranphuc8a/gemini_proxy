import {
  authTypes,
  colorSchemes,
  profileIcons,
  protocols,
  shellCommands,
  type ColorScheme,
  type ProfileDraft,
  type ProfileIcon,
  type Protocol,
  type ShellCommand,
  type TerminalProfile,
} from '../types'

export const STORAGE_KEY = 'terminal-profiles.profiles.v1'
export const ORDER_KEY = 'terminal-profiles.order.v1'
export const RECENT_KEY = 'terminal-profiles.recent.v1'
export const COLLAPSED_GROUPS_KEY = 'terminal-profiles.collapsed-groups.v1'

export interface RecentConnection {
  id: string
  connectedAt: string
}

export function loadStringList(key: string): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(stored) && stored.every((item) => typeof item === 'string') ? stored : []
  } catch {
    return []
  }
}

export function loadRecentConnections(): RecentConnection[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((item): item is RecentConnection =>
      isRecord(item) && typeof item.id === 'string' && typeof item.connectedAt === 'string',
    ).slice(0, 20)
  } catch {
    return []
  }
}

export function saveLocalList(key: string, values: string[]) {
  window.localStorage.setItem(key, JSON.stringify(values))
}

export function saveRecentConnections(recent: RecentConnection[]) {
  window.localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 20)))
}

export function moveProfile(
  profiles: TerminalProfile[],
  order: string[],
  activeId: string,
  targetGroup: string,
  targetProfileId?: string,
): { profiles: TerminalProfile[]; order: string[] } {
  const activeProfile = profiles.find((profile) => profile.id === activeId)
  if (!activeProfile || (targetProfileId === activeId && targetGroup === activeProfile.group)) {
    return { profiles, order }
  }

  const nextProfiles = profiles.map((profile) =>
    profile.id === activeId ? { ...profile, group: targetGroup } : profile,
  )
  const profileIds = new Set(profiles.map((profile) => profile.id))
  const orderedIds = [...new Set([...order.filter((id) => profileIds.has(id)), ...profiles.map((profile) => profile.id)])]
  const targetProfile = profiles.find((profile) => profile.id === targetProfileId)

  if (targetProfile && targetProfile.id !== activeId) {
    const reorderedIds = [...orderedIds]
    const [activeProfileId] = reorderedIds.splice(reorderedIds.indexOf(activeId), 1)
    reorderedIds.splice(reorderedIds.indexOf(targetProfile.id), 0, activeProfileId)
    return {
      profiles: nextProfiles,
      order: reorderedIds,
    }
  }

  if (activeProfile.group === targetGroup) return { profiles, order }
  const remaining = orderedIds.filter((id) => id !== activeId)
  const groupMembers = nextProfiles.filter((profile) => profile.group === targetGroup && profile.id !== activeId)
  const lastInGroup = [...groupMembers].reverse().find((profile) => remaining.includes(profile.id))
  const insertionIndex = lastInGroup ? remaining.indexOf(lastInGroup.id) + 1 : remaining.length
  remaining.splice(insertionIndex, 0, activeId)
  return { profiles: nextProfiles, order: remaining }
}

function fixedId(value: number) {
  return `00000000-0000-4000-8000-${value.toString().padStart(12, '0')}`
}

export const starterProfiles: TerminalProfile[] = [
  {
    id: fixedId(1),
    name: 'Production API',
    group: 'Production',
    icon: 'Server',
    protocol: 'SSH',
    connectionDetails: { host: 'api-01.prod.internal', port: 22, username: 'deploy', authType: 'agent' },
    colorScheme: 'Catppuccin Mocha',
    tags: ['api', 'production'],
    isFavorite: true,
    initialCommand: '',
    updatedAt: '2026-10-28T08:30:00.000Z',
  },
  {
    id: fixedId(2),
    name: 'Production Database',
    group: 'Production',
    icon: 'Database',
    protocol: 'SSH',
    connectionDetails: { host: 'db-primary.prod.internal', port: 22, username: 'admin', authType: 'agent' },
    colorScheme: 'Dracula',
    tags: ['database', 'production'],
    isFavorite: false,
    initialCommand: '',
    updatedAt: '2026-10-27T13:15:00.000Z',
  },
  {
    id: fixedId(3),
    name: 'Staging',
    group: 'Development',
    icon: 'Cloud',
    protocol: 'SSH',
    connectionDetails: { host: 'staging-01.internal', port: 22, username: 'ubuntu', authType: 'agent' },
    colorScheme: 'Nord',
    tags: ['staging'],
    isFavorite: true,
    initialCommand: '',
    updatedAt: '2026-10-26T16:45:00.000Z',
  },
  {
    id: fixedId(4),
    name: 'Build Runner',
    group: 'Development',
    icon: 'Cpu',
    protocol: 'SSH',
    connectionDetails: { host: 'build-02.dev.internal', port: 22, username: 'runner', authType: 'agent' },
    colorScheme: 'Tokyo Night',
    tags: ['ci', 'build'],
    isFavorite: false,
    initialCommand: '',
    updatedAt: '2026-10-24T11:00:00.000Z',
  },
  {
    id: fixedId(5),
    name: 'Local Shell',
    group: 'Personal',
    icon: 'Terminal',
    protocol: 'Local Shell',
    connectionDetails: { command: 'powershell', workingDirectory: '.' },
    colorScheme: 'Catppuccin Mocha',
    tags: ['local'],
    isFavorite: false,
    initialCommand: '',
    updatedAt: '2026-10-23T09:10:00.000Z',
  },
  {
    id: fixedId(6),
    name: 'Edge Router',
    group: 'Personal',
    icon: 'Network',
    protocol: 'Telnet',
    connectionDetails: { host: '192.168.1.1', port: 23, username: 'operator', authType: 'agent' },
    colorScheme: 'Solarized Dark',
    tags: ['homelab', 'network'],
    isFavorite: false,
    initialCommand: '',
    updatedAt: '2026-10-21T07:20:00.000Z',
  },
]

export interface LoadedProfiles {
  profiles: TerminalProfile[]
  error?: string
  shouldPersist: boolean
}

export function createProfileId() {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`
}

function isOneOf<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === 'string' && values.includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isUUID(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function isProfileBase(value: Record<string, unknown>) {
  return (
    isUUID(value.id) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    value.name.length <= 80 &&
    typeof value.group === 'string' &&
    value.group.trim().length > 0 &&
    value.group.length <= 60 &&
    isOneOf(profileIcons, value.icon) &&
    isOneOf(colorSchemes, value.colorScheme) &&
    Array.isArray(value.tags) &&
    value.tags.every((tag) => typeof tag === 'string') &&
    typeof value.isFavorite === 'boolean' &&
    typeof value.initialCommand === 'string' &&
    value.initialCommand.length <= 500 &&
    typeof value.updatedAt === 'string'
  )
}

function isProfile(value: unknown): value is TerminalProfile {
  if (!isRecord(value) || !isProfileBase(value) || !isOneOf(protocols, value.protocol)) return false
  const details = value.connectionDetails
  if (!isRecord(details)) return false

  if (value.protocol === 'SSH' || value.protocol === 'Telnet') {
    return (
      typeof details.host === 'string' &&
      details.host.trim().length > 0 &&
      typeof details.port === 'number' &&
      Number.isInteger(details.port) &&
      details.port >= 1 &&
      details.port <= 65535 &&
      typeof details.username === 'string' &&
      details.username.trim().length > 0 &&
      isOneOf(authTypes, details.authType) &&
      (details.authType !== 'key' || (typeof details.keyId === 'string' && details.keyId.trim().length > 0)) &&
      (details.keyId === undefined || typeof details.keyId === 'string')
    )
  }
  if (value.protocol === 'Local Shell') {
    return isOneOf(shellCommands, details.command) && typeof details.workingDirectory === 'string' && details.workingDirectory.trim().length > 0
  }
  return typeof details.devicePath === 'string' && details.devicePath.trim().length > 0 && typeof details.baudRate === 'number' && Number.isInteger(details.baudRate) && details.baudRate > 0
}

export function isTerminalProfile(value: unknown): value is TerminalProfile {
  return isProfile(value)
}

export function sanitizeTerminalProfile(profile: TerminalProfile): TerminalProfile {
  return sanitizeProfile(profile)
}

function isLegacyProfile(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.group === 'string' &&
    isOneOf(protocols, value.protocol) &&
    typeof value.host === 'string' &&
    typeof value.port === 'string' &&
    typeof value.username === 'string' &&
    typeof value.favorite === 'boolean'
  )
}

function sanitizeProfile(profile: TerminalProfile): TerminalProfile {
  const base = {
    id: profile.id,
    name: profile.name,
    group: profile.group,
    icon: profile.icon,
    protocol: profile.protocol,
    colorScheme: profile.colorScheme,
    tags: [...profile.tags],
    isFavorite: profile.isFavorite,
    initialCommand: profile.initialCommand,
    updatedAt: profile.updatedAt,
  }

  if (profile.protocol === 'SSH' || profile.protocol === 'Telnet') {
    const connectionDetails = {
      host: profile.connectionDetails.host,
      port: profile.connectionDetails.port,
      username: profile.connectionDetails.username,
      authType: profile.connectionDetails.authType,
      ...(profile.connectionDetails.keyId ? { keyId: profile.connectionDetails.keyId } : {}),
    }
    return { ...base, protocol: profile.protocol, connectionDetails }
  }
  if (profile.protocol === 'Local Shell') {
    return {
      ...base,
      protocol: profile.protocol,
      connectionDetails: {
        command: profile.connectionDetails.command,
        workingDirectory: profile.connectionDetails.workingDirectory,
      },
    }
  }
  return {
    ...base,
    protocol: profile.protocol,
    connectionDetails: {
      devicePath: profile.connectionDetails.devicePath,
      baudRate: profile.connectionDetails.baudRate,
    },
  }
}

function migrateLegacyProfile(profile: Record<string, unknown>): TerminalProfile {
  const protocol = profile.protocol as Protocol
  const oldColor = typeof profile.color === 'string' ? profile.color : 'blue'
  const colorByLegacyName: Record<string, ColorScheme> = {
    blue: 'Catppuccin Mocha',
    violet: 'Dracula',
    green: 'Nord',
    orange: 'Tokyo Night',
    cyan: 'Solarized Dark',
    pink: 'Dracula',
  }
  const common = {
    id: createProfileId(),
    name: profile.name as string,
    group: profile.group as string,
    icon: (protocol === 'Local Shell' ? 'Terminal' : 'Server') as ProfileIcon,
    colorScheme: colorByLegacyName[oldColor] ?? 'Catppuccin Mocha',
    tags: [] as string[],
    isFavorite: profile.favorite === true,
    initialCommand: '',
    updatedAt: typeof profile.updatedAt === 'string' ? profile.updatedAt : new Date(0).toISOString(),
  }

  if (protocol === 'Local Shell') {
    const shell = isOneOf(shellCommands, profile.command) ? profile.command : 'powershell'
    return {
      ...common,
      protocol,
      connectionDetails: {
        command: shell,
        workingDirectory: typeof profile.workingDirectory === 'string' ? profile.workingDirectory : '.',
      },
    }
  }
  if (protocol === 'Serial') {
    return {
      ...common,
      protocol,
      connectionDetails: {
        devicePath: profile.host as string,
        baudRate: 9600,
      },
    }
  }
  const parsedPort = Number(profile.port)
  return {
    ...common,
    protocol,
    connectionDetails: {
      host: profile.host as string,
      port: Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
        ? parsedPort
        : protocol === 'Telnet' ? 23 : 22,
      username: profile.username as string,
      authType: 'agent',
    },
  }
}

export function formValuesFromProfile(profile?: TerminalProfile): ProfileDraft {
  const values: ProfileDraft = {
    name: profile?.name ?? '',
    group: profile?.group ?? 'Production',
    protocol: profile?.protocol ?? 'SSH',
    icon: profile?.icon ?? 'Server',
    isFavorite: profile?.isFavorite ?? false,
    host: '',
    port: '22',
    username: '',
    authType: 'agent',
    password: '',
    keyId: '',
    command: 'powershell',
    workingDirectory: '.',
    devicePath: '',
    baudRate: '9600',
    colorScheme: profile?.colorScheme ?? 'Catppuccin Mocha',
    tags: profile?.tags.join(', ') ?? '',
    initialCommand: profile?.initialCommand ?? '',
  }

  if (!profile) return values
  if (profile.protocol === 'SSH' || profile.protocol === 'Telnet') {
    values.host = profile.connectionDetails.host
    values.port = String(profile.connectionDetails.port)
    values.username = profile.connectionDetails.username
    values.authType = profile.connectionDetails.authType
    values.keyId = profile.connectionDetails.keyId ?? ''
  } else if (profile.protocol === 'Local Shell') {
    values.command = profile.connectionDetails.command
    values.workingDirectory = profile.connectionDetails.workingDirectory
  } else {
    values.devicePath = profile.connectionDetails.devicePath
    values.baudRate = String(profile.connectionDetails.baudRate)
  }
  return values
}

export function profileFromDraft(draft: ProfileDraft, id: string, updatedAt: string): TerminalProfile {
  const common = {
    id,
    name: draft.name.trim(),
    group: draft.group.trim(),
    icon: draft.icon,
    colorScheme: draft.colorScheme,
    tags: [...new Set(draft.tags.split(',').map((tag) => tag.trim()).filter(Boolean))],
    isFavorite: draft.isFavorite,
    initialCommand: draft.initialCommand.trim(),
    updatedAt,
  }

  if (draft.protocol === 'SSH' || draft.protocol === 'Telnet') {
    return sanitizeProfile({
      ...common,
      protocol: draft.protocol,
      connectionDetails: {
        host: draft.host.trim(),
        port: Number(draft.port),
        username: draft.username.trim(),
        authType: draft.authType,
        ...(draft.authType === 'key' ? { keyId: draft.keyId.trim() } : {}),
      },
    })
  }
  if (draft.protocol === 'Local Shell') {
    return {
      ...common,
      protocol: draft.protocol,
      connectionDetails: {
        command: draft.command as ShellCommand,
        workingDirectory: draft.workingDirectory.trim(),
      },
    }
  }
  return {
    ...common,
    protocol: draft.protocol,
    connectionDetails: {
      devicePath: draft.devicePath.trim(),
      baudRate: Number(draft.baudRate),
    },
  }
}

export function loadProfiles(): LoadedProfiles {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored === null) return { profiles: starterProfiles, shouldPersist: true }

    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) {
      return {
        profiles: starterProfiles,
        error: 'Dữ liệu đã lưu không đúng định dạng. Đang hiển thị dữ liệu mẫu.',
        shouldPersist: false,
      }
    }

    if (parsed.every(isProfile)) {
      return { profiles: parsed.map(sanitizeProfile), shouldPersist: true }
    }

    if (parsed.every(isLegacyProfile)) {
      return {
        profiles: parsed.map((profile) => migrateLegacyProfile(profile)),
        shouldPersist: true,
      }
    }

    return {
      profiles: starterProfiles,
      error: 'Dữ liệu đã lưu không đúng định dạng. Đang hiển thị dữ liệu mẫu.',
      shouldPersist: false,
    }
  } catch {
    return {
      profiles: starterProfiles,
      error: 'Không thể đọc hồ sơ đã lưu. Đang hiển thị dữ liệu mẫu.',
      shouldPersist: false,
    }
  }
}

export function saveProfiles(profiles: TerminalProfile[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles.map(sanitizeProfile)))
}

function searchableConnection(profile: TerminalProfile) {
  if (profile.protocol === 'SSH' || profile.protocol === 'Telnet') {
    return `${profile.connectionDetails.username} ${profile.connectionDetails.host} ${profile.connectionDetails.port}`
  }
  if (profile.protocol === 'Local Shell') {
    return `${profile.connectionDetails.command} ${profile.connectionDetails.workingDirectory}`
  }
  return `${profile.connectionDetails.devicePath} ${profile.connectionDetails.baudRate}`
}

export function filterProfiles(
  profiles: TerminalProfile[],
  query: string,
  group: string,
  protocol: string,
): TerminalProfile[] {
  const normalized = query.trim().toLocaleLowerCase()
  return profiles.filter((profile) => {
    const matchesQuery =
      !normalized ||
      [profile.name, profile.group, profile.protocol, ...profile.tags, searchableConnection(profile)]
        .join(' ')
        .toLocaleLowerCase()
        .includes(normalized)
    return (
      matchesQuery &&
      (!group || profile.group === group) &&
      (!protocol || profile.protocol === protocol)
    )
  })
}
