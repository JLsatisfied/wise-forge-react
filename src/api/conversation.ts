import { API_BASE, http } from './http'
import { useAuthStore } from '@/store/auth'
import type { Conversation, ConversationBranches } from '@/types'

interface ListResult {
  code: number
  msg?: string
  data?: unknown[]
}

interface WriteResult {
  code: number
  msg?: string
}

function bodyOf(conversation: Conversation): {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  pinnedAt: number | null
  branches: ConversationBranches
} {
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    pinnedAt: conversation.pinnedAt ?? null,
    branches: conversation.branches ?? { rootIds: [], activeLeafId: '', nodes: {} }
  }
}

/** 关页时用 keepalive 把最后一次改动送到接口。IndexedDB 在同一时刻已经先写过 */
function sendKeepalive(path: string, body: unknown): void {
  const token = useAuthStore.getState().token
  if (!token) return
  void fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body),
    keepalive: true,
    credentials: 'include'
  }).catch(() => undefined)
}

export const conversationApi = {
  async list(): Promise<unknown[] | null> {
    const { data } = await http.get<ListResult>('/conversations')
    if (data.code !== 0 || !Array.isArray(data.data)) return null
    return data.data
  },

  /** code 1 是内容本身无法保存，不再重试；网络失败返回 false，留给下次保存 */
  async save(conversation: Conversation): Promise<boolean> {
    try {
      const { data } = await http.post<WriteResult>('/conversations/save', bodyOf(conversation), {
        timeout: 30000
      })
      return data.code === 0 || data.code === 1
    } catch {
      return false
    }
  },

  async remove(id: string): Promise<boolean> {
    try {
      const { data } = await http.post<WriteResult>('/conversations/delete', { id })
      return data.code === 0
    } catch {
      return false
    }
  },

  saveKeepalive(conversation: Conversation): void {
    sendKeepalive('conversations/save', bodyOf(conversation))
  },

  removeKeepalive(id: string): void {
    sendKeepalive('conversations/delete', { id })
  }
}
