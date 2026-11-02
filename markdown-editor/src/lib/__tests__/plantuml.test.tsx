import { describe, expect, it } from 'vitest'
import { render } from './renderHelper'
import { fenceBarePlantUml, prepareMarkdown } from '../prepareMarkdown'

describe('PlantUML Markdown support', () => {
  it('renders PlantUML, PUML and UML fences through the Mermaid preview', () => {
    for (const language of ['plantuml', 'puml', 'uml']) {
      const root = render(`\`\`\`${language}\n@startuml\nAlice -> Bob: hello\n@enduml\n\`\`\``)
      expect(root.querySelector('.plantuml-diagram .mermaid-loading')).not.toBeNull()
    }
  })

  it('wraps bare PlantUML without changing source line count', () => {
    const source = 'before\n\n@startuml\nAlice -> Bob: hello\n@enduml\n\nafter'
    const prepared = prepareMarkdown(source)
    expect(prepared.text.split('\n')).toHaveLength(source.split('\n').length)
    expect(prepared.text).toContain('```plantuml\nAlice -> Bob: hello\n```')
    const root = render(source)
    expect(root.querySelector('.plantuml-diagram .mermaid-loading')).not.toBeNull()
  })

  it('does not rewrite fenced code or an unclosed diagram', () => {
    const fenced = '```text\n@startuml\nx\n@enduml\n```'
    expect(fenceBarePlantUml(fenced)).toBe(fenced)
    const unclosed = '@startuml\nAlice -> Bob'
    expect(fenceBarePlantUml(unclosed)).toBe(unclosed)
  })

  it('shows original source when a construct is unsupported', () => {
    const root = render('```puml\n@startuml\n!include remote.puml\n@enduml\n```')
    expect(root.querySelector('.plantuml-error[role="alert"]')?.textContent).toContain('tiền xử lý')
    expect(root.querySelector('.plantuml-error details pre')?.textContent).toContain('!include remote.puml')
  })
})
