import { it } from 'vitest'
import mermaid from 'mermaid'
it('probe', async () => {
  const cases: Record<string,string> = {
    seq1: 'sequenceDiagram\n  participant A as Alice\n  participant DB@{ "type": "database" } as Data base\n  A->>+DB: hi #35; x\n  DB-->>-A: ok\n  A->>B:  \n  A<<->>B: both\n  Note over A,B: x<br/>y\n  critical hello\n  A-)B: x\n  end\n  par a\n A->>B: x\n and b\n A->>B: y\n end',
    seq2: 'sequenceDiagram\n  title Hello\n  autonumber\n  box transparent Grp\n participant A\n participant B\n end\n create participant C\n A->>C: x\n destroy C\n  A-xB: x',
    flow: 'flowchart TD\n  A((●)) --> B["x"]\n  B --> C{"q"}\n  C -- "yes" --> D(((■)))\n  subgraph S["lane"]\n  E(["👤 A"])\n  end\n E -.-> D\n F[("db")]\n G(("i"))',
    cls: 'classDiagram\n  class A {\n    <<interface>>\n    +String name\n    +run() void\n  }\n  A <|-- B\n  A "1" *-- "n" B : has\n  namespace pk {\n    class X\n  }\n  note for A "hello"\n  class L~T~',
    st: 'stateDiagram-v2\n  [*] --> S\n  state "Long name" as L\n  S --> L : e\n  state X {\n    [*] --> Y\n    --\n    [*] --> Z\n  }\n  state F <<fork>>\n  S : desc\n  note left of S : hi',
    mm: 'mindmap\n  root((r))\n    a\n      b\n    c',
  }
  for (const [k, v] of Object.entries(cases)) {
    try { await mermaid.parse(v); console.log('OK', k) } catch (e: any) { console.log('FAIL', k, String(e.message).slice(0, 300)) }
  }
})
