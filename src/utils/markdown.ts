/**
 * 把流式文本按顶层块切开，已完成的块内容不再变化，
 * 渲染时可以命中 memo，只重新解析正在生成的那一块 —— 实现增量渲染。
 *
 * 空行是块的分界；围栏代码块内部的空行不参与切分。
 */
export function splitMarkdownBlocks(text: string): string[] {
  if (!text) return []

  const lines = text.split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let inFence = false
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
    const fence = /^\s{0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (!inFence) {
        inFence = true
        fenceChar = fence[1][0]
      } else if (fence[1][0] === fenceChar) {
        inFence = false
      }
    }

    if (!inFence && line.trim() === '') {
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
  }

  push()
  return blocks
}
