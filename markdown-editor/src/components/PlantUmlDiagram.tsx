import { useMemo } from 'react'
import MermaidDiagram from './MermaidDiagram'
import { translatePlantUml } from '../lib/diagrams/plantuml/translate'

interface PlantUmlDiagramProps {
  source: string
  theme: 'light' | 'dark'
}

function PlantUmlDiagram({ source, theme }: PlantUmlDiagramProps) {
  const result = useMemo(() => {
    try {
      return { translation: translatePlantUml(source), error: '' }
    } catch (cause) {
      return { translation: null, error: cause instanceof Error ? cause.message : 'Không thể xử lý sơ đồ PlantUML.' }
    }
  }, [source])

  if (!result.translation) {
    return (
      <div className="mermaid-error plantuml-error" role="alert">
        <strong>Không thể render sơ đồ PlantUML</strong>
        <pre>{result.error}</pre>
        <details>
          <summary>Mã nguồn</summary>
          <pre>{source}</pre>
        </details>
      </div>
    )
  }

  return (
    <div className="plantuml-diagram">
      {result.translation.warnings.length > 0 && (
        <details className="plantuml-warnings">
          <summary>Các thành phần được giản lược ({result.translation.warnings.length})</summary>
          <ul>{result.translation.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul>
        </details>
      )}
      <MermaidDiagram source={result.translation.mermaid} theme={theme} />
    </div>
  )
}

export default PlantUmlDiagram
