/**
 * Shared pieces of the PlantUML → Mermaid translators (md-render task 9, batch M7).
 *
 * Everything here is line based and LINEAR in the size of the source: no regular expression nests an unbounded
 * quantifier, none searches the rest of the line from every position, and every loop advances. The translators do
 * not guess: a construct they do not know throws `PlantUmlUnsupported` and the reader sees the source instead.
 */

export type DiagramKind = 'sequence' | 'class' | 'state' | 'activity' | 'usecase' | 'component' | 'mindmap'

export interface Translation {
  kind: DiagramKind
  /** Mermaid source for `mermaid.render`. */
  mermaid: string
  /** What was dropped or approximated; shown folded under the diagram. */
  warnings: string[]
}

/** The input is something the offline translator does not draw (never a guess). */
export class PlantUmlUnsupported extends Error {
  kind: string
  constructor(kind: string, message: string) {
    super(message)
    this.name = 'PlantUmlUnsupported'
    this.kind = kind
  }
}

/** Mermaid refuses (and a browser stalls on) very large sources; its own default limit is 50,000 characters. */
export const MERMAID_MAX = 50000
/** Longest source line looked at; a longer line is cut for analysis and noted. */
export const LINE_MAX = 2000

export interface Cleaned {
  /** The meaningful lines, trimmed, in order. */
  lines: string[]
  /** 1-based source line of each entry of `lines`. */
  at: number[]
  /** `left to right direction` → 'LR', `top to bottom direction` → 'TB'. */
  direction: 'LR' | 'TB' | ''
  title: string
  warnings: string[]
}

const IGNORED = /^(?:skinparam\b|hide\b|show\b|scale\b|!pragma\b|!theme\b|!style\b|skin\b|newpage\b|allow_?mixing\b|set\s+namespaceSeparator\b|!option\b)/i
const PREPROCESSOR = /^!(?:include|includeurl|includesub|import|define|undef|procedure|function|unquoted|if|ifdef|ifndef|else|elseif|endif|while|endwhile|foreach|endfor|dump_memory|assert|return|log)\b/i
const WARNED_BLOCK_START = /^(?:legend|header|footer|caption)\b/i

/**
 * Removes what draws nothing: comments (`'…` lines and `/' … '/` blocks), `skinparam` (and its `{ … }` block), `hide`,
 * `scale`, themes; reads the direction and the title; `legend`/`header`/`footer`/`caption` become warnings.
 * Preprocessor lines (`!include`, `!define`…) throw: their output cannot be known here.
 */
export function cleanLines(source: string, kind: string): Cleaned {
  const lines: string[] = []
  const at: number[] = []
  const warnings: string[] = []
  let direction: Cleaned['direction'] = ''
  let title = ''
  let inBlockComment = false
  let skipUntil: RegExp | null = null
  let skinBraces = 0
  let titleBlock = false
  const raw = source.split('\n')
  for (let index = 0; index < raw.length; index++) {
    let line = raw[index]
    if (line.length > LINE_MAX) {
      line = line.slice(0, LINE_MAX)
      warnings.push(`Dòng ${index + 1} quá dài, đã cắt.`)
    }
    line = line.trim()
    if (inBlockComment) {
      const close = line.indexOf("'/")
      if (close === -1) continue
      inBlockComment = false
      line = line.slice(close + 2).trim()
    }
    while (line.startsWith("/'")) {
      const close = line.indexOf("'/", 2)
      if (close === -1) {
        inBlockComment = true
        line = ''
        break
      }
      line = line.slice(close + 2).trim()
    }
    if (!line || line.startsWith("'")) continue
    if (skipUntil) {
      if (skipUntil.test(line)) skipUntil = null
      continue
    }
    if (titleBlock) {
      if (/^end\s*title$/i.test(line)) titleBlock = false
      else title = title ? `${title}\\n${line}` : line
      continue
    }
    if (skinBraces > 0) {
      for (let c = 0; c < line.length; c++) {
        if (line[c] === '{') skinBraces++
        else if (line[c] === '}') skinBraces--
      }
      continue
    }
    if (/^skinparam\b/i.test(line) && /\{\s*$/.test(line)) {
      skinBraces = 1
      continue
    }
    if (PREPROCESSOR.test(line)) {
      throw new PlantUmlUnsupported(kind, `Chưa hỗ trợ lệnh tiền xử lý: ${line.split(/\s/)[0]}`)
    }
    if (IGNORED.test(line)) continue
    if (/^left\s+to\s+right\s+direction$/i.test(line)) {
      direction = 'LR'
      continue
    }
    if (/^top\s+to\s+bottom\s+direction$/i.test(line)) {
      direction = 'TB'
      continue
    }
    const oneTitle = /^title\s+(\S.*)$/i.exec(line)
    if (oneTitle) {
      title = oneTitle[1]
      continue
    }
    if (/^title$/i.test(line)) {
      titleBlock = true
      continue
    }
    if (WARNED_BLOCK_START.test(line)) {
      const word = line.split(/\s/)[0].toLowerCase()
      warnings.push(`Bỏ "${word}" (chưa vẽ).`)
      if (word === 'legend' || /^(?:header|footer)$/.test(word) && /^(?:header|footer)\s*$/i.test(line)) {
        skipUntil = new RegExp(`^end\\s*${word}$`, 'i')
      }
      continue
    }
    lines.push(line)
    at.push(index + 1)
  }
  return { lines, at, direction, title, warnings }
}

const ENTITY_SAFE = /[^\w .,:!?()+*/=@%&$-]/

/**
 * A label for a Mermaid text position (message, note, node label): `#` and `;` as entity codes, quotes and angle
 * brackets as entities, PlantUML's `\n` and `%n()` as `<br/>`, creole markup stripped. Never contains a raw `"`.
 */
export function label(text: string): string {
  let out = ''
  const clean = plainText(text)
  const value = clean.length > LINE_MAX ? clean.slice(0, LINE_MAX) : clean
  for (let index = 0; index < value.length; index++) {
    const ch = value[index]
    if (ch === '\\' && value[index + 1] === 'n') {
      out += '<br/>'
      index++
    } else if (ch === '#') out += '#35;'
    else if (ch === ';') out += '#59;'
    else if (ch === '"') out += '#quot;'
    else if (ch === '<') out += '#lt;'
    else if (ch === '>') out += '#gt;'
    else if (ch === '&') out += '#amp;'
    else if (ch === '\r' || ch === '\n') out += ' '
    else out += ch
  }
  return out.replace(/%n\(\)/g, '<br/>').trim()
}

/** Creole/HTML-ish markup PlantUML labels carry: `**bold**`, `//italic//`, `<b>…</b>`, `<color:red>`. Text only. */
export function plainText(text: string): string {
  return text
    .replace(/<\/?(?:b|i|u|s|w|size|color|back|font|img|sub|sup)(?::[^>]{0,40})?>/gi, '')
    .replace(/\*\*([^*]{0,200})\*\*/g, '$1')
    .replace(/\/\/([^/]{0,200})\/\//g, '$1')
}

/** Unwraps one pair of double quotes. */
export function unquote(text: string): string {
  const t = text.trim()
  return t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"' ? t.slice(1, -1) : t
}

/** `#RRGGBB`, `#red`, `#red;line:blue` after a name or keyword. */
export const COLOR_SUFFIX = /\s+#[0-9A-Za-z]+(?:[/|\\-][#0-9A-Za-z]+)?(?:;[^\s]*)?$/

/** Reserved by Mermaid in the diagram types we write: such a name cannot be an id as it is. */
const RESERVED = new Set(
  (
    'end box loop alt else opt par and critical option break rect note over left right of as participant actor ' +
    'activate deactivate create destroy autonumber title links link properties details style classdef class ' +
    'click subgraph direction graph flowchart state namespace default call href cssclass interface ' +
    'stop start root section mindmap sequencediagram classdiagram statediagram'
  ).split(' ')
)

/**
 * Maps PlantUML names (possibly quoted, with spaces or punctuation) to ids Mermaid takes: a plain identifier stays as it
 * is (so the picture and the source agree), anything else is `<prefix><n>`. The same name always gets the same id.
 */
export class IdMap {
  private byName = new Map<string, string>()
  private used = new Set<string>()
  private counter = 0
  constructor(private prefix = 'N') {}

  id(name: string): string {
    const key = name.trim()
    const hit = this.byName.get(key)
    if (hit) return hit
    let id = key
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(key) || RESERVED.has(key.toLowerCase()) || this.used.has(key)) {
      do {
        this.counter += 1
        id = `${this.prefix}${this.counter}`
      } while (this.used.has(id) || this.byName.has(id))
    }
    this.byName.set(key, id)
    this.used.add(id)
    return id
  }

  has(name: string): boolean {
    return this.byName.has(name.trim())
  }
}

/** Throws when the translated text is too large for Mermaid. */
export function limitOutput(kind: string, mermaid: string): string {
  if (mermaid.length > MERMAID_MAX) throw new PlantUmlUnsupported(kind, 'Sơ đồ quá lớn để vẽ offline.')
  return mermaid
}

/** Mermaid `---\ntitle: …\n---` header for the diagram types that read it (everything but sequence). */
export function frontMatter(title: string): string {
  if (!title) return ''
  return `---\ntitle: ${JSON.stringify(plainText(title).replace(/\\n/g, ' '))}\n---\n`
}

export { ENTITY_SAFE }

/** A `Unsupported` for a line the translator does not know. */
export function unknownLine(kind: string, line: string, number: number): PlantUmlUnsupported {
  const shown = line.length > 60 ? `${line.slice(0, 60)}…` : line
  return new PlantUmlUnsupported(kind, `Dòng ${number} chưa hỗ trợ: ${shown}`)
}
