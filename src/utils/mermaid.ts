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

const BREAK_TAG = /<br\s*\/?>/gi

const FLOW_HEADER = /^(?:flowchart(?:-elk)?|graph|swimlane-beta)\b/i

/** 未加引号的 <br/>、斜杠、问号、冒号会被流程图词法当成符号，整张图解析失败。 */
const LABEL_RISK = /[<>#:&?;*/\\|()[\]{}]/

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeLabel(text: string) {
  return text.trim().replace(BREAK_TAG, '<br>').replace(/"/g, '#quot;')
}

function needsQuote(text: string) {
  return LABEL_RISK.test(text)
}

/** 引号里的括号、斜杠不能再被当成新标签，否则会套出第二层引号。 */
function maskQuotes(line: string) {
  const quotes: string[] = []
  const masked = line.replace(/"[^"]*"/g, (match) => {
    const token = `\u0000${quotes.length}\u0000`
    quotes.push(match)
    return token
  })
  return { masked, quotes }
}

function unmaskQuotes(line: string, quotes: string[]) {
  return line.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => quotes[Number(index)] ?? '')
}

function outsideQuotes(line: string, transform: (masked: string) => string) {
  const { masked, quotes } = maskQuotes(line)
  return unmaskQuotes(transform(masked), quotes)
}

function quoteEdges(line: string) {
  return line.replace(/\|([^|\n]+)\|/g, (whole, label: string) => {
    const trimmed = label.trim()
    if (!trimmed || (trimmed.startsWith('"') && trimmed.endsWith('"'))) return whole
    if (!needsQuote(trimmed)) return whole
    return `|"${escapeLabel(trimmed)}"|`
  })
}

/** 复合外形的内层分隔符留给更长的形状处理，普通文字里的括号仍要包进同一对引号。 */
function isNestedShape(open: string, inner: string) {
  const text = inner.trim()
  if (open === '[' && /^[[(/\\]/.test(text)) return true
  if (open === '{' && text.startsWith('{')) return true
  if (open === '(' && /^[([{]/.test(text)) return true
  return false
}

function quoteBetween(line: string, open: string, close: string) {
  const pattern = new RegExp(`${escapeRegExp(open)}([\\s\\S]*?)${escapeRegExp(close)}`, 'g')
  return line.replace(pattern, (whole, inner: string) => {
    if (isNestedShape(open, inner)) return whole
    const trimmed = inner.trim()
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return `${open}${trimmed.replace(BREAK_TAG, '<br>')}${close}`
    }
    if (!needsQuote(trimmed)) return whole
    return `${open}"${escapeLabel(trimmed)}"${close}`
  })
}

function quoteFlowLine(line: string) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('%%')) return line
  if (/^(?:style|classDef|class|linkStyle|click|direction)\b/.test(trimmed)) return line
  const shapes: Array<[string, string]> = [
    ['[[', ']]'],
    ['[(', ')]'],
    ['[/', '/]'],
    ['[\\', '\\]'],
    ['[/', '\\]'],
    ['[\\', '/]'],
    ['[', ']'],
    ['{{', '}}'],
    ['{', '}'],
    ['((', '))'],
    ['(', ')']
  ]
  const quoted = shapes.reduce(
    (current, [open, close]) => outsideQuotes(current, (masked) => quoteBetween(masked, open, close)),
    line
  )
  return outsideQuotes(quoted, quoteEdges)
}

/** 把模型常见的流程图写法改成 Mermaid 能解析的标签。其它图种只修正换行标签。 */
export function normalizeMermaid(source: string) {
  const withBreaks = source.replace(BREAK_TAG, '<br>')
  const header = withBreaks.trimStart().split('\n', 1)[0]?.trim() ?? ''
  if (!FLOW_HEADER.test(header)) return withBreaks
  return withBreaks
    .split('\n')
    .map((line) => quoteFlowLine(line))
    .join('\n')
}

const svgCache = new Map<string, string>()
const pendingCache = new Map<string, Promise<string>>()

function cacheKey(code: string, theme: string) {
  return `${theme}\n${code}`
}

/** 同一段源码和主题只画一次。切换对话或虚拟列表重新挂载时直接复用 */
export function readCachedMermaid(code: string, theme: string) {
  return svgCache.get(cacheKey(code, theme)) ?? null
}

export function writeCachedMermaid(code: string, theme: string, svg: string) {
  svgCache.set(cacheKey(code, theme), svg)
}

export function readPendingMermaid(code: string, theme: string) {
  return pendingCache.get(cacheKey(code, theme)) ?? null
}

export function writePendingMermaid(code: string, theme: string, pending: Promise<string>) {
  pendingCache.set(cacheKey(code, theme), pending)
}

export function clearPendingMermaid(code: string, theme: string) {
  pendingCache.delete(cacheKey(code, theme))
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
