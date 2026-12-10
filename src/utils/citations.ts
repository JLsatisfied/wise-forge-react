import type { SearchCitation, SearchSource } from '@/types'

function codePointOffset(text: string, codePoints: number): number {
  if (codePoints <= 0) return 0
  let units = 0
  let seen = 0
  while (units < text.length && seen < codePoints) {
    const code = text.charCodeAt(units)
    units += code >= 0xd800 && code <= 0xdbff ? 2 : 1
    seen += 1
  }
  return units
}

export function sameSourceUrl(left: string, right: string): boolean {
  const clean = (value: string) => {
    try {
      const url = new URL(value)
      const host = url.hostname.replace(/^www\./i, '')
      const path = url.pathname.replace(/\/+$/, '')
      return `${host}${path}${url.search}`
    } catch {
      return value.trim()
    }
  }
  return clean(left) === clean(right)
}

function fencedRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  const marker = /```/g
  let openAt = -1
  let match = marker.exec(text)
  while (match) {
    if (openAt < 0) {
      openAt = match.index
    } else {
      ranges.push([openAt, match.index + match[0].length])
      openAt = -1
    }
    match = marker.exec(text)
  }
  if (openAt >= 0) ranges.push([openAt, text.length])
  return ranges
}

function outsideInlineCode(text: string, index: number): number {
  const lineStart = text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
  const lineBreak = text.indexOf('\n', index)
  const lineEnd = lineBreak < 0 ? text.length : lineBreak
  const line = text.slice(lineStart, lineEnd)
  const local = index - lineStart
  let open = -1
  for (let cursor = 0; cursor < line.length; cursor += 1) {
    if (line[cursor] !== '`') continue
    if (open < 0) {
      open = cursor
      continue
    }
    if (local > open && local <= cursor) return lineStart + cursor + 1
    open = -1
  }
  return index
}

/**
 * 把上游的引用位置插成 Markdown 链接。编号与资料列表一致，正文原文不改。
 */
export function withCitationMarkers(
  content: string,
  citations: SearchCitation[] | undefined,
  sources: SearchSource[] | undefined
): string {
  if (!content || !citations?.length || !sources?.length) return content
  const fences = fencedRanges(content)
  const groups = new Map<number, number[]>()

  for (const citation of citations) {
    const sourceIndex = sources.findIndex((source) => sameSourceUrl(source.url, citation.url))
    if (sourceIndex < 0) continue
    const at = outsideInlineCode(content, codePointOffset(content, citation.end))
    if (fences.some(([start, end]) => at >= start && at < end)) continue
    const numbers = groups.get(at) || []
    const number = sourceIndex + 1
    if (!numbers.includes(number)) numbers.push(number)
    groups.set(at, numbers)
  }

  let text = content
  const points = [...groups.entries()].sort((left, right) => right[0] - left[0])
  for (const [at, numbers] of points) {
    numbers.sort((left, right) => left - right)
    const marks = numbers.map((number) => `[${number}](#cite-${number})`).join('')
    text = `${text.slice(0, at)}${marks}${text.slice(at)}`
  }
  return text
}
