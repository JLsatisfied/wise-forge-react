const DIAGRAM_START =
  /^(?:sequenceDiagram|flowchart|graph|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline|quadrantChart|block-beta|requirementDiagram|sankey-beta|xychart-beta|C4Context|C4Container)\b/i

const DIAGRAM_LINE =
  /^(?:participant|actor|Note|alt|else|end|loop|opt|par|and|rect|critical|option|break|activate|deactivate|autonumber|title|accTitle|accDescr|box|section|direction|class|state|%%)\b/i

export function isDiagramStart(line: string): boolean {
  return DIAGRAM_START.test(line.trim())
}

/** 时序图中间常有空行，这些行仍属于同一张图 */
export function diagramContinues(line: string): boolean {
  if (line.trim() === '') return true
  if (/^\s+\S/.test(line)) return true
  const trimmed = line.trim()
  if (isDiagramStart(trimmed) || DIAGRAM_LINE.test(trimmed)) return true
  return /->>|-->>|-->|->|==>|-\.-|-\)|\.\.>/.test(trimmed)
}

/** 从一整块 Markdown 里取出 Mermaid 源码；不是图则返回 null */
export function mermaidSource(block: string): string | null {
  const trimmed = block.trim()
  if (!trimmed) return null

  const fenced = /^```([^\n`]*)\n([\s\S]*?)\n?```$/.exec(trimmed)
  if (fenced) {
    const lang = fenced[1].trim().toLowerCase()
    const body = fenced[2].replace(/^\n+|\s+$/g, '')
    if (!body) return null
    if (lang === 'mermaid' || isDiagramStart(lang) || (!lang && isDiagramStart(body))) return body
    return null
  }

  if (isDiagramStart(trimmed) && trimmed.includes('\n')) return trimmed
  return null
}
