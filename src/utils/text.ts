/** 把 Markdown 粗略转成适合朗读的纯文本（去标记，保留正文与代码内容） */
export function markdownToPlainText(markdown: string): string {
  let text = markdown

  // 围栏代码块：去掉围栏，保留代码内容
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code: string) => ` ${code} `)
  // 图片保留 alt，链接保留文字
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  // HTML 标签
  text = text.replace(/<[^>]+>/g, ' ')
  // 标题、引用、列表标记
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '')
  text = text.replace(/^\s{0,3}>\s?/gm, '')
  text = text.replace(/^\s{0,3}([-*+]|\d{1,9}[.)])\s+/gm, '')
  // 表格分隔行与竖线
  text = text.replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ')
  text = text.replace(/\|/g, ' ')
  // 行内代码、强调、删除线
  text = text.replace(/`([^`]+)`/g, '$1')
  text = text.replace(/(\*\*|__)(.*?)\1/g, '$2')
  text = text.replace(/(\*|_)(.*?)\1/g, '$2')
  text = text.replace(/~~(.*?)~~/g, '$1')
  // 分割线
  text = text.replace(/^\s*([-*_])\s*\1\s*\1[\s\S]*$/gm, ' ')

  return text.replace(/\s+/g, ' ').trim()
}

/** 超过上游单次上限时按句子切分，保证朗读连续且不超限 */
export function splitSpeechText(text: string, maxLength: number): string[] {
  if (text.length <= maxLength) return [text]

  const sentences = text.match(/[^。！？；.!?;\n]+[。！？；.!?;\n]?/g) || [text]
  const chunks: string[] = []
  let current = ''

  for (const raw of sentences) {
    const sentence = raw.trim()
    if (!sentence) continue
    if (sentence.length > maxLength) {
      if (current) {
        chunks.push(current)
        current = ''
      }
      for (let index = 0; index < sentence.length; index += maxLength) {
        chunks.push(sentence.slice(index, index + maxLength))
      }
      continue
    }
    if ((current + sentence).length > maxLength) {
      chunks.push(current)
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current) chunks.push(current)
  return chunks
}
