import {
  cleanLines,
  frontMatter,
  IdMap,
  label,
  limitOutput,
  plainText,
  type Cleaned,
  type DiagramKind,
  type Translation,
  unknownLine,
  unquote
} from './common'

const START = /^@start(uml|mindmap|wbs)\b/i
const END = /^@end(uml|mindmap|wbs)\b/i

function unwrap(source: string): { source: string; requested: DiagramKind | '' } {
  const lines = source.split('\n')
  let first = 0
  while (first < lines.length && !lines[first].trim()) first++
  let last = lines.length - 1
  while (last >= first && !lines[last].trim()) last--
  const start = START.exec(lines[first]?.trim() ?? '')
  if (!start) return { source, requested: '' }
  const end = END.exec(lines[last]?.trim() ?? '')
  if (!end || start[1].toLowerCase() !== end[1].toLowerCase()) {
    throw new Error('Thiếu cặp @start… / @end… hợp lệ.')
  }
  const kind = start[1].toLowerCase()
  return {
    source: lines.slice(first + 1, last).join('\n'),
    requested: kind === 'mindmap' || kind === 'wbs' ? 'mindmap' : ''
  }
}

function inferKind(lines: string[]): DiagramKind {
  const text = lines.join('\n')
  if (/^(?:abstract\s+)?(?:class|enum|annotation)\b/im.test(text) ||
      /^\S.*(?:<\|--|\*--|o--|--\|>|\.\.>)\s*\S/im.test(text)) return 'class'
  if (/^(?:state\s+|[*]\s*-->|[*]\s*<--)/im.test(text)) return 'state'
  if (/^(?:usecase|use\s+case)\b/im.test(text)) return 'usecase'
  if (/^(?:component|node|database|package|cloud|queue)\b/im.test(text)) return 'component'
  if (/^interface\b/im.test(text)) return 'class'
  if (/^actor\b/im.test(text) && /-->\s*\([^)]*\)/im.test(text)) return 'usecase'
  if (/^(?:start|stop|end|:.*;|if\s*\(|while\s*\(|repeat\b)/im.test(text)) return 'activity'
  if (/\b(participant|boundary|control|entity|collections|queue)\b/i.test(text) ||
      /^(?:actor|participant)\b/im.test(text) && /(?:->>|-->>|->|-->|-x|-\))/i.test(text) ||
      /^\S.*\s+(?:--?>>|--?>|-[x)]|--[x)])\s+\S+\s*:/im.test(text)) return 'sequence'
  if (/^[-*#]+\s*\S/m.test(text)) return 'mindmap'
  throw new Error('Không nhận diện được loại sơ đồ PlantUML hoặc sơ đồ có cú pháp chưa hỗ trợ.')
}

function prepared(source: string, requested: DiagramKind | ''): { kind: DiagramKind; clean: Cleaned } {
  let kind = requested
  if (!kind) {
    try {
      kind = inferKind(source.split('\n').map((line) => line.trim()).filter(Boolean))
    } catch (error) {
      if (source.split('\n').some((line) => /^\s*!/.test(line))) cleanLines(source, 'PlantUML')
      throw error
    }
  }
  const clean = cleanLines(source, kind)
  if (clean.lines.length === 0) throw new Error('Sơ đồ không có nội dung.')
  return { kind, clean }
}

function finish(kind: DiagramKind, clean: Cleaned, body: string, hasTitle = true): Translation {
  const header = hasTitle ? frontMatter(clean.title) : clean.title ? `title ${label(clean.title)}\n` : ''
  return { kind, mermaid: limitOutput(kind, `${header}${body.trim()}\n`), warnings: clean.warnings }
}

function sequence(clean: Cleaned): Translation {
  const ids = new IdMap('P')
  const aliases = new Map<string, string>()
  const lines: string[] = []
  const ensure = (raw: string): string => {
    const name = unquote(raw)
    if (!name) throw new Error('Thiếu tên participant.')
    const id = ids.id(name)
    if (!aliases.has(name)) {
      aliases.set(name, id)
      lines.push(`participant ${id} as "${label(name)}"`)
    }
    return id
  }
  const arrowMap: Record<string, string> = {
    '->': '->', '-->': '-->', '->>': '->>', '-->>': '-->>',
    '=>': '->>', '==>': '->>', '-x': '-x', '--x': '--x', '-)': '-)', '--)': '--)'
  }
  const active: string[] = []
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    let m = /^(actor|participant|boundary|control|entity|database|collections|queue)\s+(.+)$/i.exec(line)
    if (m) {
      const decl = /^("[^"]+"|\S+?)(?:\s+as\s+(.+))?$/i.exec(m[2])
      if (!decl) throw unknownLine('sequence', line, clean.at[i])
      const id = unquote(decl[1])
      const name = unquote(decl[2] || decl[1])
      const mermaidId = ids.id(id)
      aliases.set(id, mermaidId)
      lines.push(`${m[1].toLowerCase() === 'actor' ? 'actor' : 'participant'} ${mermaidId} as "${label(name)}"`)
      continue
    }
    m = /^note\s+(left|right|over)\s+of\s+(.+?)\s*:\s*(.*)$/i.exec(line)
    if (m) {
      const targets = m[2].split(',').map((v) => ensure(v.trim()))
      lines.push(`Note ${m[1].toLowerCase()} of ${targets.join(',')}: ${label(m[3])}`)
      continue
    }
    m = /^(loop|alt|opt|par|critical|break|else|and|end)(?:\s+(.*))?$/i.exec(line)
    if (m) {
      const command = m[1].toLowerCase()
      if (command === 'else' && !active.includes('alt')) throw unknownLine('sequence', line, clean.at[i])
      if (command === 'and' && !active.includes('par')) throw unknownLine('sequence', line, clean.at[i])
      if (command === 'end') {
        if (!active.length) throw unknownLine('sequence', line, clean.at[i])
        active.pop()
        lines.push('end')
      } else if (command === 'else' || command === 'and') {
        lines.push(`${command}${m[2] ? ` ${label(m[2])}` : ''}`)
      } else {
        active.push(command)
        lines.push(`${command}${m[2] ? ` ${label(m[2])}` : ''}`)
      }
      continue
    }
    if (/^autonumber(?:\s|$)/i.test(line)) {
      lines.push('autonumber')
      continue
    }
    m = /^(.+?)\s+(-{1,2}>>|-{1,2}>|={1,2}>|--[x)]|-[x)])\s*(?:\+|-)?\s*(.+?)(?:\s*:\s*(.*))?$/.exec(line)
    if (m) {
      const sourceId = ensure(m[1].trim())
      const arrow = arrowMap[m[2]]
      if (!arrow) throw unknownLine('sequence', line, clean.at[i])
      const targetId = ensure(m[3].trim())
      lines.push(`${sourceId}${arrow}${targetId}: ${label(m[4] || '')}`)
      continue
    }
    throw unknownLine('sequence', line, clean.at[i])
  }
  if (active.length) throw new Error('Thiếu `end` cho khối sequence.')
  return finish('sequence', clean, `sequenceDiagram\n${clean.title ? `title ${label(clean.title)}\n` : ''}${lines.join('\n')}`, false)
}

const CLASS_RELATION = /^(.*?)\s+(<\|--|--\|>|<\|\.|-\.?\|>|<\.\.|\.\.>|<\.\.|<\*--|\*--|o--|--o|<--|-->|<\.\.-|--)\s+(.*?)(?:\s*:\s*(.*))?$/

function classDiagram(clean: Cleaned): Translation {
  const ids = new IdMap('C')
  const out: string[] = ['classDiagram']
  let current = ''
  let depth = 0
  const id = (v: string) => ids.id(unquote(v))
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    let m = /^(?:(abstract)\s+)?(class|interface|enum|annotation)\s+("[^"]+"|\S+?)(?:\s*<<([^>]+)>>)?\s*(\{)?$/i.exec(line)
    if (m) {
      const name = id(m[3])
      const stereotype = m[4] ? ` <<${label(m[4])}>>` : m[1] ? ' <<abstract>>' : ''
      out.push(`${m[2].toLowerCase()} ${name}${stereotype}${m[5] ? ' {' : ''}`)
      if (m[5]) { current = name; depth = 1 }
      continue
    }
    if (current) {
      if (line === '}') {
        depth--
        if (depth === 0) current = ''
        out.push('}')
        continue
      }
      if (line.endsWith('{')) { depth++; continue }
      const member = line.replace(/^[-+]$/, '').trim()
      if (!member) continue
      if (/^(?:--|\\.\\.)/.test(member)) { out.push(`  ${label(member)}`); continue }
      if (/^[+#~-]/.test(member) || /^[\w$][\w$.[\]<>?, ]{0,80}(?:\(\s*[^)]*\s*\)(?:\s*:\s*[\w.[\]<>?, ]+)?)?$/.test(member)) {
        out.push(`  ${label(member)}`)
        continue
      }
      throw unknownLine('class', line, clean.at[i])
    }
    m = CLASS_RELATION.exec(line)
    if (m) {
      const left = id(m[1].trim())
      const right = id(m[3].trim())
      const multiplicity = /^\s*"[^"]+"\s*$/.test(m[1]) || /^\s*"[^"]+"\s*$/.test(m[3])
      if (multiplicity) throw unknownLine('class', line, clean.at[i])
      out.push(`${left} ${m[2]} ${right}${m[4] ? ` : ${label(m[4])}` : ''}`)
      continue
    }
    m = /^(?:namespace|package)\s+(.+?)\s*\{$/i.exec(line)
    if (m) { out.push(`namespace ${id(m[1])} {`); current = ''; depth = 0; continue }
    if (line === '}') { out.push('}'); continue }
    throw unknownLine('class', line, clean.at[i])
  }
  if (current) throw new Error('Thiếu `}` đóng khai báo class.')
  return finish('class', clean, out.join('\n'))
}

function stateDiagram(clean: Cleaned): Translation {
  const ids = new IdMap('S')
  const out = ['stateDiagram-v2']
  let nesting = 0
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    let m = /^state\s+("[^"]+"|\S+?)(?:\s+as\s+(\S+))?(?:\s*\{\s*)?$/i.exec(line)
    if (m) {
      const name = unquote(m[1])
      const ident = ids.id(m[2] || name)
      const declaration = m[2] ? `state "${label(name)}" as ${ident}` : `state ${ident}`
      out.push(`${declaration}${/\{\s*$/.test(line) ? ' {' : ''}`)
      if (/\{\s*$/.test(line)) nesting++
      continue
    }
    if (line === '}') {
      if (!nesting) throw unknownLine('state', line, clean.at[i])
      nesting--
      out.push('}')
      continue
    }
    m = /^(.+?)\s+(-->|->|--|<-|<--)\s+(.+?)(?:\s*:\s*(.*))?$/.exec(line)
    if (m) {
      const left = /^\[\*\]$/.test(m[1]) ? '[*]' : ids.id(unquote(m[1]))
      const right = /^\[\*\]$/.test(m[3]) ? '[*]' : ids.id(unquote(m[3]))
      const arrow = m[2] === '<-' ? '-->' : m[2] === '<--' ? '-->' : m[2]
      const [from, to] = m[2].startsWith('<') ? [right, left] : [left, right]
      out.push(`${from} ${arrow} ${to}${m[4] ? ` : ${label(m[4])}` : ''}`)
      continue
    }
    m = /^("[^"]+"|\S+?)\s*:\s*(.+)$/.exec(line)
    if (m) {
      out.push(`${ids.id(unquote(m[1]))} : ${label(m[2])}`)
      continue
    }
    if (/^(?:--|note\s)/i.test(line)) throw unknownLine('state', line, clean.at[i])
    throw unknownLine('state', line, clean.at[i])
  }
  if (nesting) throw new Error('Thiếu `}` đóng trạng thái lồng nhau.')
  return finish('state', clean, out.join('\n'))
}

function activity(clean: Cleaned): Translation {
  const out = ['flowchart TD']
  let serial = 0
  let ends: string[] = []
  let pending: { from: string; label: string } | null = null
  const edge = (from: string, to: string, text?: string) =>
    out.push(`${from} --${text ? ` "${label(text)}" ` : ''}--> ${to}`)
  const node = (text: string, shape: 'rect' | 'diamond' | 'round' = 'rect', connect = true) => {
    const key = `A${++serial}`
    const value = label(text)
    const body = shape === 'diamond' ? `${key}{"${value}"}` :
      shape === 'round' ? `${key}(["${value}"])` : `${key}["${value}"]`
    out.push(body)
    if (connect) {
      for (const from of ends) edge(from, key, pending?.from === from ? pending.label : undefined)
      pending = null
    }
    ends = [key]
    return key
  }
  const stack: Array<{ decision: string; thenEnds: string[]; hasElse: boolean }> = []
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    if (/^start$/i.test(line)) { node('Bắt đầu', 'round'); continue }
    if (/^(?:stop|end)$/i.test(line)) { node('Kết thúc', 'round'); continue }
    let m = /^:\s*(.+?)\s*;$/.exec(line)
    if (m) { node(m[1]); continue }
    m = /^if\s*\((.+)\)\s*then(?:\s*\((.*)\))?$/i.exec(line)
    if (m) {
      const before = ends
      const decision = node(m[1], 'diamond', false)
      for (const from of before) edge(from, decision)
      stack.push({ decision, thenEnds: [], hasElse: false })
      ends = [decision]
      pending = { from: decision, label: m[2] || 'yes' }
      continue
    }
    if (/^else(?:\s*\(.*\))?$/i.test(line)) {
      const frame = stack[stack.length - 1]
      if (!frame || frame.hasElse) throw unknownLine('activity', line, clean.at[i])
      frame.thenEnds = ends
      frame.hasElse = true
      const choice = /^else\s*\((.*)\)$/i.exec(line)
      ends = [frame.decision]
      pending = { from: frame.decision, label: choice?.[1] || 'no' }
      continue
    }
    if (/^endif$/i.test(line)) {
      const frame = stack.pop()
      if (!frame) throw unknownLine('activity', line, clean.at[i])
      const branchEnds = ends
      const merge = node('', 'round', false)
      out[out.length - 1] = `${merge}(( ))`
      for (const from of frame.thenEnds) edge(from, merge)
      for (const from of branchEnds) edge(from, merge)
      if (!frame.hasElse) edge(frame.decision, merge, 'no')
      ends = [merge]
      pending = null
      continue
    }
    throw unknownLine('activity', line, clean.at[i])
  }
  if (stack.length) throw new Error('Thiếu `endif` trong sơ đồ activity.')
  return finish('activity', clean, out.join('\n'))
}

function relationshipDiagram(clean: Cleaned, kind: 'usecase' | 'component'): Translation {
  const ids = new IdMap(kind === 'usecase' ? 'U' : 'C')
  const out = ['flowchart LR']
  const declared = new Map<string, { id: string; shape: 'actor' | 'usecase' | 'component' | 'database' }>()
  const groups: string[] = []
  const addNode = (raw: string, shape: 'actor' | 'usecase' | 'component' | 'database' = kind === 'usecase' ? 'usecase' : 'component') => {
    const match = /^("[^"]+"|\([^)]*\)|\S+?)(?:\s+as\s+(\S+))?$/.exec(raw.trim())
    if (!match) throw new Error('Tên thành phần không hợp lệ.')
    const name = unquote(match[1]).replace(/^\((.*)\)$/, '$1')
    const alias = match[2] || ''
    const existing = declared.get(name) || (alias && declared.get(alias))
    if (existing) return existing.id
    const key = ids.id(alias || name)
    declared.set(name, { id: key, shape })
    if (alias) declared.set(alias, { id: key, shape })
    {
      const text = label(name)
      out.push(shape === 'actor' ? `${key}(["${text}"])` :
        shape === 'usecase' ? `${key}(("${text}"))` :
          shape === 'database' ? `${key}[("${text}")]` : `${key}["${text}"]`)
    }
    return key
  }
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    let m = /^(?:rectangle|package)\s+("[^"]+"|\S+)(?:\s+as\s+(\S+))?\s*\{$/i.exec(line)
    if (kind === 'usecase' && m) {
      const name = unquote(m[1])
      const group = ids.id(m[2] || name)
      out.push(`subgraph ${group}["${label(name)}"]`)
      groups.push(group)
      continue
    }
    if (line === '}' && kind === 'usecase' && groups.length) {
      groups.pop()
      out.push('end')
      continue
    }
    m = /^(actor|usecase|use\s+case|component|interface|node|database|package|cloud|queue)\s+(.+)$/i.exec(line)
    if (m) {
      const category = m[1].toLowerCase().replace(/\s+/g, '')
      const shape = category === 'actor' ? 'actor' : category.startsWith('usecase') ? 'usecase' :
        category === 'database' ? 'database' : 'component'
      addNode(m[2], shape)
      continue
    }
    m = /^(.*?)\s+(<\|--|--\|>|<\.\.|\.{2}>|<\.\.>|-->|<-|->|--|-\.)\s+(.*?)(?:\s*:\s*(.*))?$/.exec(line)
    if (m) {
      const left = addNode(m[1])
      const right = addNode(m[3])
      const arrow = m[2] === '<|--' ? '--|>' : m[2] === '--|>' ? '--|>' :
        m[2] === '<..' || m[2] === '<..>' ? '-.->' :
          m[2] === '-.' || m[2] === '..>' ? '-.->' : '-->'
      const [from, to] = m[2].startsWith('<') ? [right, left] : [left, right]
      out.push(`${from} ${arrow}${m[4] ? `|${label(m[4])}|` : ''} ${to}`)
      continue
    }
    if (kind === 'usecase' && /^\([^)]*\)(?:\s+as\s+\S+)?$/.test(line)) {
      addNode(line, 'usecase')
      continue
    }
    throw unknownLine(kind, line, clean.at[i])
  }
  if (groups.length) throw new Error('Thiếu `}` đóng khung sơ đồ use case.')
  return finish(kind, clean, out.join('\n'))
}

function mindmap(clean: Cleaned): Translation {
  const out = ['mindmap']
  let root = false
  let previousDepth = 0
  for (let i = 0; i < clean.lines.length; i++) {
    const line = clean.lines[i]
    const match = /^(\s*)([*#+-]+)\s*(.+)$/.exec(line)
    if (!match) throw unknownLine('mindmap', line, clean.at[i])
    const depth = match[2].length - 1
    const text = plainText(unquote(match[3]))
    if (!root) {
      if (depth !== 0) throw unknownLine('mindmap', line, clean.at[i])
      out.push(`  root((${label(text)}))`)
      root = true
      continue
    }
    if (depth > previousDepth + 1) throw unknownLine('mindmap', line, clean.at[i])
    out.push(`${'  '.repeat(depth + 2)}${label(text)}`)
    previousDepth = depth
  }
  return finish('mindmap', clean, out.join('\n'))
}

const TRANSLATORS: Record<DiagramKind, (clean: Cleaned) => Translation> = {
  sequence,
  class: classDiagram,
  state: stateDiagram,
  activity,
  usecase: (clean) => relationshipDiagram(clean, 'usecase'),
  component: (clean) => relationshipDiagram(clean, 'component'),
  mindmap
}

/** Translate the supported PlantUML subset to Mermaid, without executing PlantUML directives or includes. */
export function translatePlantUml(source: string): Translation {
  if (source.length > 200_000) throw new Error('Mã PlantUML quá lớn để xử lý an toàn.')
  const unwrapped = unwrap(source)
  const { kind, clean } = prepared(unwrapped.source, unwrapped.requested)
  return TRANSLATORS[kind](clean)
}
