import { strings } from '@/i18n/copy'
import { API_BASE, getErrorMessage, http } from './http'
import { useAuthStore } from '@/store/auth'
import type { Conversation, ConversationBranches } from '@/types'

interface ListResult {
  code: number
  msg?: string
  data?: unknown[]
}

interface DetailResult {
  code: number
  msg?: string
  data?: unknown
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
    pinnedAt: conversation.pinnedAt ? 1 : 0,
    branches: conversation.branches ?? { rootIds: [], activeLeafId: '', nodes: {} }
  }
}

/** 关页时把最后一次改动发给接口。页面正在关闭，来不及等结果再写 IndexedDB */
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

  async detail(id: string): Promise<unknown | null> {
    const { data } = await http.get<DetailResult>('/conversations/detail', { params: { id } })
    if (data.code !== 0 || !data.data) return null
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

  /**
   * 只有接口确认写入才算成功。
   * code 1 是内容本身无法保存，不再重试；网络失败可以再试。
   */
  async commit(conversation: Conversation): Promise<{ ok: boolean; retry: boolean; msg?: string }> {
    try {
      const { data } = await http.post<WriteResult>('/conversations/save', bodyOf(conversation), {
        timeout: 30000
      })
      if (data.code === 0) return { ok: true, retry: false }
      return { ok: false, retry: data.code !== 1, msg: data.msg }
    } catch (error) {
      return { ok: false, retry: true, msg: getErrorMessage(error, strings().saveFailed) }
    }
  },

  async pin(id: string, pinnedAt: 0 | 1): Promise<{ ok: boolean; msg?: string }> {
    try {
      const { data } = await http.post<WriteResult>('/conversations/pin', { id, pinnedAt })
      return { ok: data.code === 0, msg: data.msg }
    } catch (error) {
      return { ok: false, msg: getErrorMessage(error, strings().pinFailed) }
    }
  },

  async remove(id: string): Promise<boolean> {
    const result = await conversationApi.removeResult(id)
    return result.ok
  },

  async removeResult(id: string): Promise<{ ok: boolean; msg?: string }> {
    try {
      const { data } = await http.post<WriteResult>('/conversations/delete', { id })
      return { ok: data.code === 0, msg: data.msg }
    } catch (error) {
      return { ok: false, msg: getErrorMessage(error, strings().deleteFailed) }
    }
  },

  saveKeepalive(conversation: Conversation): void {
    sendKeepalive('conversations/save', bodyOf(conversation))
  },

  removeKeepalive(id: string): void {
    sendKeepalive('conversations/delete', { id })
  }
}
