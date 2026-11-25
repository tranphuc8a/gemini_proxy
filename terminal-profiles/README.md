# Terminal Profiles

A React and Vite application for organizing terminal connection profiles. The
FastAPI webapp collection publishes it at `tranphuc8a/terminal-profiles`.

## Run locally

```powershell
npm install
npm run dev
```

## Validate and publish

```powershell
npm run type-check
npm run lint
npm test
npm run build
node ..\scripts\build-webapps.mjs --only terminal-profiles
```

Profiles support SSH, Telnet, Local Shell, and Serial settings, groups, tags,
favorites, Lucide icons, color schemes, quick edit, duplicate, and confirmed
delete. The command palette supports keyboard selection and direct connection.
Profiles can be reordered or moved between collapsible groups; pinned profiles
and a short recent-connection history stay available at the top. Preferences,
order, recent connections, and profiles are stored in this browser's
`localStorage`; they are not synced to a server.

Settings can export versioned JSON (optionally masking connection identifiers
or encrypting the entire export with Web Crypto) and import that JSON or a
user-selected OpenSSH config file. SSH `Host` aliases become profiles;
`Include` directives and wildcard hosts are not expanded.

Local Shell profiles can open a real interactive shell through the separately
installed Node daemon in `daemon/`. The daemon binds only to IPv4 loopback,
requires an exact web-app Origin allowlist and a random 256-bit pairing token,
accepts only the four configured shell names, limits concurrent sessions, and
terminates the PTY when its WebSocket closes. Child processes receive a
small allowlist of environment variables. A Local Shell's configured working
directory is validated before spawn. No initial command is executed
automatically.

Run the app and daemon locally in separate PowerShell windows:

```powershell
cd terminal-profiles
npm run dev
```

```powershell
cd terminal-profiles\daemon
npm install
$env:TERMINAL_DAEMON_ORIGINS = "http://localhost:5173"
npm start
```

The daemon prints a one-run pairing token. In the app's Settings, enter
`ws://127.0.0.1:46820/terminal` and that token. The URL and token remain in
memory only and are not written to localStorage. Set the Origin variable to
the exact origin shown in the browser address bar. Stop the daemon with
Ctrl+C; this closes all its terminal processes. Serving the app from a remote
HTTPS site may require a separately secured loopback relay; the included
daemon does not provide TLS.

SSH, Telnet, and Serial profiles do not start remote sessions. The daemon
rejects all protocols except Local Shell; the UI displays their unsupported
status and never sends their hosts or credentials to the local service. SSH
profiles remain configuration records only.

Passwords are transient form values and are never persisted. Private keys are
represented by a `keyId` reference only. Imports and exports never include
password or private-key contents. Use a passphrase when an export contains
unmasked host or username information.

Typography uses a shared CSS size scale so labels, controls, metadata, and
headings have predictable hierarchy across screen sizes.
