export const protocols = ['SSH', 'Local Shell', 'Telnet', 'Serial'] as const
export const authTypes = ['password', 'key', 'agent'] as const
export const shellCommands = ['bash', 'zsh', 'powershell', 'cmd'] as const
export const profileIcons = ['Server', 'Terminal', 'Database', 'Cloud', 'Cpu', 'Monitor', 'Network'] as const
export const colorSchemes = ['Catppuccin Mocha', 'Dracula', 'Nord', 'Tokyo Night', 'Solarized Dark'] as const

export type Protocol = (typeof protocols)[number]
export type AuthType = (typeof authTypes)[number]
export type ShellCommand = (typeof shellCommands)[number]
export type ProfileIcon = (typeof profileIcons)[number]
export type ColorScheme = (typeof colorSchemes)[number]
export type Section = 'profiles' | 'groups' | 'vault' | 'settings'

interface ProfileBase {
  id: string
  name: string
  group: string
  icon: ProfileIcon
  colorScheme: ColorScheme
  tags: string[]
  isFavorite: boolean
  initialCommand: string
  updatedAt: string
}

interface NetworkConnection {
  host: string
  port: number
  username: string
  authType: AuthType
  keyId?: string
}

export type TerminalProfile =
  | (ProfileBase & { protocol: 'SSH'; connectionDetails: NetworkConnection })
  | (ProfileBase & { protocol: 'Telnet'; connectionDetails: NetworkConnection })
  | (ProfileBase & {
      protocol: 'Local Shell'
      connectionDetails: { command: ShellCommand; workingDirectory: string }
    })
  | (ProfileBase & {
      protocol: 'Serial'
      connectionDetails: { devicePath: string; baudRate: number }
    })

export interface ProfileFormValues {
  name: string
  group: string
  protocol: Protocol
  icon: ProfileIcon
  isFavorite: boolean
  host: string
  port: string
  username: string
  authType: AuthType
  password: string
  keyId: string
  command: ShellCommand
  workingDirectory: string
  devicePath: string
  baudRate: string
  colorScheme: ColorScheme
  tags: string
  initialCommand: string
}

export type ProfileDraft = ProfileFormValues

export interface TerminalSession {
  id: string
  profile: TerminalProfile
  status: 'connecting' | 'connected' | 'disconnected' | 'error' | 'unsupported'
  statusDetail?: string
}
