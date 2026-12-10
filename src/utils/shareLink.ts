import type { Conversation } from '@/types'

const STORAGE_PREFIX = 'wise-forge-react:shares:'

export interface ShareRecord {
  id: string
  fingerprint: string
}

function storageKey(userId: number) {
  return `${STORAGE_PREFIX}${userId}`
}

/** 用标题和当前可见内容判断链接是否还是最新副本 */
export function shareFingerprint(conversation: Conversation): string {
  const body = conversation.messages
    .map((message) => `${message.role}\n${message.content}\n${message.reasoning || ''}`)
    .join('\n---\n')
  const text = `${conversation.title}\n${body}`
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

export function shareUrl(id: string): string {
  return `${window.location.origin}/share/${id}`
}

function readMap(userId: number): Record<string, ShareRecord> {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, ShareRecord>
  } catch {
    return {}
  }
}

export function loadShareRecord(userId: number, conversationId: string): ShareRecord | null {
  const record = readMap(userId)[conversationId]
  if (!record || typeof record.id !== 'string' || typeof record.fingerprint !== 'string') return null
  return record
}

export function saveShareRecord(userId: number, conversationId: string, record: ShareRecord) {
  const map = readMap(userId)
  map[conversationId] = record
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(map))
  } catch {
    // 记不住本地链接时，下次创建仍会复用服务端上的同一条链接
  }
}
