import type { ChatMessage } from '@/types'

export interface FindHit {
  messageId: string
  occurrence: number
}

export function collectFindHits(messages: ChatMessage[], query: string): FindHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: FindHit[] = []
  for (const message of messages) {
    const text = message.content.toLowerCase()
    let from = 0
    let occurrence = 0
    while (from < text.length) {
      const at = text.indexOf(needle, from)
      if (at < 0) break
      hits.push({ messageId: message.id, occurrence })
      occurrence += 1
      from = at + Math.max(needle.length, 1)
    }
  }
  return hits
}
