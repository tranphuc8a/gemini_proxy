import mermaid from 'mermaid'
import { describe, expect, it } from 'vitest'
import { translatePlantUml } from './translate'

const CASES: Array<[string, string]> = [
  ['sequence', '@startuml\nAlice -> Bob: hello\n@enduml'],
  ['class', 'class User {\n  +id: int\n}\nclass Repo\nUser --> Repo : stores'],
  ['state', '@startuml\n[*] --> Idle\nIdle --> Done : finish\n@enduml'],
  ['activity', '@startuml\nstart\n:Load data;\nif (valid?) then (yes)\n:Save;\nelse (no)\n:Show error;\nendif\nstop\n@enduml'],
  ['use case', '@startuml\nactor User\nusecase "Sign in" as Login\nUser --> Login\n@enduml'],
  ['component', '@startuml\ncomponent Web\ncomponent API\nWeb --> API : HTTP\n@enduml'],
  ['mind map', '@startmindmap\n* Root\n** Child\n*** Detail\n** Sibling\n@endmindmap']
]

describe('offline PlantUML translation', () => {
  it.each(CASES)('translates and renders a supported %s diagram', async (_name, source) => {
    const result = translatePlantUml(source)
    await expect(mermaid.parse(result.mermaid)).resolves.toBeTruthy()
    expect(result.mermaid).not.toContain('@start')
  })

  it('escapes markup in labels and rejects unsupported directives', () => {
    const result = translatePlantUml('@startuml\nA -> B : <script>alert(1)</script>\n@enduml')
    expect(result.mermaid).not.toContain('<script>')
    expect(() => translatePlantUml('@startuml\n!include remote.puml\n@enduml')).toThrow(/tiền xử lý/)
  })

  it('reports unknown syntax rather than silently dropping it', () => {
    expect(() => translatePlantUml('@startuml\nskinparam monochrome true\nmystery syntax\n@enduml'))
      .toThrow(/chưa hỗ trợ/)
  })
})
