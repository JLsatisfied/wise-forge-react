import { diagramContinues, isDiagramStart } from './mermaid'

/**
 * 把流式文本按顶层块切开，已完成的块内容不再变化，
 * 渲染时可以命中 memo，只重新解析正在生成的那一块 —— 实现增量渲染。
 *
 * 空行是块的分界；围栏代码块、$$ 公式和 Mermaid 图内部的空行不参与切分。
 */
function opensDisplayMath(line: string): boolean {
  const trimmed = line.trim()
  if (trimmed === '$$') return true
  if (trimmed.startsWith('$$') && !trimmed.slice(2).includes('$$')) return true
  return trimmed.startsWith('\\[') && !trimmed.includes('\\]')
}

function closesDisplayMath(line: string): boolean {
  const trimmed = line.trim()
  if (trimmed === '$$' || trimmed.endsWith('$$')) return true
  return trimmed.includes('\\]')
}

function consumeFence(text: string, start: number): number {
  const lineEnd = text.indexOf('\n', start)
  const line = lineEnd < 0 ? text.slice(start) : text.slice(start, lineEnd)
  const open = /^( {0,3})(`{3,}|~{3,})/.exec(line)
  if (!open) return start
  const marker = open[2][0]
  const min = open[2].length
  let cursor = lineEnd < 0 ? text.length : lineEnd + 1
  const close = new RegExp(`^ {0,3}${marker}{${min},}\\s*$`)
  while (cursor < text.length) {
    const nextEnd = text.indexOf('\n', cursor)
    const nextLine = nextEnd < 0 ? text.slice(cursor) : text.slice(cursor, nextEnd)
    if (close.test(nextLine)) return nextEnd < 0 ? text.length : nextEnd + 1
    if (nextEnd < 0) return text.length
    cursor = nextEnd + 1
  }
  return text.length
}

function consumeInlineCode(text: string, start: number): number {
  let size = 0
  while (text[start + size] === '`') size += 1
  const closer = text.indexOf('`'.repeat(size), start + size)
  if (closer < 0) return text.length
  return closer + size
}

/**
 * 模型常用 \[ \]、\( \)。CommonMark 会把 \[ 显示成 [，
 * 而公式解析只认 $，所以先换成 $$ / $，且不改代码块里的内容。
 */
export function normalizeMathDelimiters(text: string): string {
  if (!text.includes('\\[') && !text.includes('\\(')) return text

  let out = ''
  let index = 0
  while (index < text.length) {
    const atLineStart = index === 0 || text[index - 1] === '\n'
    if (atLineStart && /^( {0,3})(`{3,}|~{3,})/.test(text.slice(index))) {
      const end = consumeFence(text, index)
      out += text.slice(index, end)
      index = end
      continue
    }
    if (text[index] === '`') {
      const end = consumeInlineCode(text, index)
      out += text.slice(index, end)
      index = end
      continue
    }
    const display = text.startsWith('\\[', index)
    const inline = text.startsWith('\\(', index)
    if ((display || inline) && text[index - 1] !== '\\') {
      const closeToken = display ? '\\]' : '\\)'
      const close = text.indexOf(closeToken, index + 2)
      if (close < 0) {
        out += text.slice(index)
        break
      }
      const body = text.slice(index + 2, close).trim()
      out += display ? `$$\n${body}\n$$` : `$${body}$`
      index = close + closeToken.length
      continue
    }
    out += text[index]
    index += 1
  }
  return out
}

export function splitMarkdownBlocks(text: string): string[] {
  if (!text) return []

  const lines = text.split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let inFence = false
  let inMath = false
  let inDiagram = false
  let fenceChar = ''

  const isListLine = (line: string) => /^\s{0,3}([-*+]|\d{1,9}[.)])\s+/.test(line)
  const isQuoteLine = (line: string) => /^\s{0,3}>/.test(line)
  const nextMeaningfulLine = (from: number): string => {
    for (let index = from; index < lines.length; index += 1) {
      if (lines[index].trim() !== '') return lines[index]
    }
    return ''
  }

  const push = () => {
    if (current.length === 0) return
    blocks.push(current.join('\n'))
    current = []
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (inDiagram && !inFence && line.trim() !== '' && !diagramContinues(line)) {
      inDiagram = false
      push()
    }
    if (inMath) {
      if (closesDisplayMath(line)) inMath = false
    } else {
      const fence = /^\s{0,3}(`{3,}|~{3,})/.exec(line)
      if (fence) {
        if (!inFence) {
          inFence = true
          fenceChar = fence[1][0]
        } else if (fence[1][0] === fenceChar) {
          inFence = false
        }
      } else if (!inFence && opensDisplayMath(line)) {
        inMath = true
      }
    }

    if (!inFence && !inMath && !inDiagram && line.trim() === '') {
      // 松散列表 / 多段引用里的空行不切块，否则列表会被拆成多段、编号重新开始
      const firstLine = current.find((item) => item.trim() !== '') ?? ''
      const nextLine = nextMeaningfulLine(index + 1)
      const keepTogether =
        (isListLine(firstLine) && (isListLine(nextLine) || /^\s{2,}\S/.test(nextLine))) ||
        (isQuoteLine(firstLine) && isQuoteLine(nextLine))

      if (keepTogether && nextLine) {
        current.push('')
        continue
      }

      push()
      continue
    }
    current.push(line)
    if (!inFence && !inMath && isDiagramStart(line)) inDiagram = true
  }

  push()
  return blocks
}
