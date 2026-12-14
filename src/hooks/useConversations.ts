import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { App } from 'antd'
import type { ChatMessage, Conversation, ConversationBranches, MessageVersion } from '@/types'
import {
  appendMessagesToBranches,
  dropSubtree,
  ensureBranches,
  forkUserMessage,
  patchBranchMessage,
  pathMessages,
  switchMessageVersion,
  versionOf
} from '@/utils/branches'
import { conversationApi } from '@/api/conversation'
import {
  clearLegacyConversationStorage,
  deleteStoredConversation,
  deleteStoredConversationNow,
  listStoredConversations,
  putStoredConversation,
  putStoredConversations
} from '@/utils/conversationDb'
import { normalizeConversation } from '@/utils/storage'
import { isDefaultTitle, strings } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import { uid } from '@/utils/id'
const TITLE_MAX_LENGTH = 32

function pendingKey(userId: number): string {
  return `wise-forge-react:pending-save:${userId}`
}

function readPending(userId: number): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(pendingKey(userId)) || '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function writePending(userId: number, ids: string[]) {
  const key = pendingKey(userId)
  if (ids.length === 0) localStorage.removeItem(key)
  else localStorage.setItem(key, JSON.stringify([...new Set(ids)]))
}

function applyBranches(conv: Conversation, branches: ConversationBranches): Conversation {
  return {
    ...conv,
    branches,
    messages: pathMessages(branches),
    updatedAt: Date.now()
  }
}

function compareConversations(a: Conversation, b: Conversation): number {
  const pinDelta = (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)
  if (pinDelta !== 0) return pinDelta
  return b.updatedAt - a.updatedAt
}

export function makeConversationTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return strings().newChat
  return clean.length > TITLE_MAX_LENGTH ? `${clean.slice(0, TITLE_MAX_LENGTH)}…` : clean
}

export function useConversations(userId: number) {
  const { t } = useI18n()
  const { message: toast } = App.useApp()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const latestRef = useRef(conversations)
  latestRef.current = conversations
  const dirtyRef = useRef(new Set<string>())
  const removedRef = useRef(new Set<string>())
  // 重命名、置顶、删除请求进行中时，普通保存先让路，避免用旧快照覆盖接口结果
  const metaRef = useRef(new Set<string>())
  const goneRef = useRef(new Set<string>())
  const tailRef = useRef(new Map<string, Promise<unknown>>())

  const enqueue = useCallback(<T,>(id: string, task: () => Promise<T>): Promise<T> => {
    const prev = tailRef.current.get(id) ?? Promise.resolve()
    const next = prev.then(task, task)
    tailRef.current.set(id, next)
    return next
  }, [])

  const markDirty = useCallback((id: string) => {
    removedRef.current.delete(id)
    dirtyRef.current.add(id)
  }, [])

  const persistDelete = useCallback(async (id: string) => {
    const removed = userId ? await conversationApi.remove(id) : true
    if (!removed) {
      removedRef.current.add(id)
      return
    }
    try {
      await deleteStoredConversation(userId, id)
      removedRef.current.delete(id)
    } catch {
      removedRef.current.add(id)
    }
  }, [userId])

  const flush = useCallback(async () => {
    if (!userId) return
    const removed = [...removedRef.current]
    const removedSet = new Set(removed)
    const dirty = [...dirtyRef.current].filter((id) => !removedSet.has(id))
    if (dirty.length === 0 && removed.length === 0) return
    dirtyRef.current = new Set()
    removedRef.current = new Set()

    for (const id of removed) {
      await persistDelete(id)
    }
    for (const id of dirty) {
      await enqueue(id, async () => {
        if (goneRef.current.has(id)) return
        if (removedRef.current.has(id)) {
          await persistDelete(id)
          return
        }
        if (metaRef.current.has(id)) {
          dirtyRef.current.add(id)
          return
        }
        const conv = latestRef.current.find((item) => item.id === id)
        if (!conv) return
        const result = await conversationApi.commit(conv)
        if (goneRef.current.has(id)) return
        if (!result.ok) {
          if (result.retry) dirtyRef.current.add(id)
          return
        }
        const saved = latestRef.current.find((item) => item.id === id) ?? conv
        try {
          await putStoredConversation(userId, saved)
          writePending(
            userId,
            readPending(userId).filter((pendingId) => pendingId !== id)
          )
        } catch {
          dirtyRef.current.add(id)
        }
      })
    }
  }, [enqueue, userId, persistDelete])

  // 先读 IndexedDB。这个用户还没有本地记录时，再向接口要，并写回 IndexedDB
  useEffect(() => {
    if (!userId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const applyList = (rows: Conversation[]) => {
      const pending = latestRef.current.filter(
        (item) => dirtyRef.current.has(item.id) && !removedRef.current.has(item.id)
      )
      const merged = [...rows]
      pending.forEach((item) => {
        if (!merged.some((row) => row.id === item.id)) merged.push(item)
      })
      setConversations(merged)
      setActiveId((current) => {
        if (current && merged.some((item) => item.id === current)) return current
        return [...merged].sort(compareConversations)[0]?.id ?? null
      })
    }

    const load = async () => {
      let local: Conversation[] = []
      try {
        const stored = await listStoredConversations(userId)
        local = stored
          .map(normalizeConversation)
          .filter((item): item is Conversation => item !== null)
      } catch {
        local = []
      }
      if (cancelled) return
      const pending = readPending(userId)
      if (local.length > 0 && pending.length === 0) {
        applyList(local)
        clearLegacyConversationStorage(userId)
        return
      }
      const remoteRows = await conversationApi.list()
      if (cancelled || !remoteRows) {
        if (local.length > 0) applyList(local)
        return
      }
      const remote = remoteRows
        .map(normalizeConversation)
        .filter((item): item is Conversation => item !== null)
      const remoteById = new Map(remote.map((item) => [item.id, item]))
      const merged =
        pending.length === 0
          ? remote
          : local.map((item) => remoteById.get(item.id) ?? item)
      if (pending.length > 0) {
        pending.forEach((id) => {
          const remoteItem = remoteById.get(id)
          if (remoteItem && !merged.some((item) => item.id === id)) merged.push(remoteItem)
        })
      }
      try {
        await putStoredConversations(userId, pending.length === 0 ? remote : merged.filter((item) => remoteById.has(item.id)))
        writePending(userId, [])
      } catch {
        // 接口结果先用来显示，本地写入失败时下次仍会再读接口
      }
      if (cancelled) return
      applyList(merged)
      clearLegacyConversationStorage(userId)
    }
    load()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  // 对话有变动后先请求接口，成功再写入 IndexedDB
  useEffect(() => {
    if (loading) return
    const timer = window.setTimeout(() => {
      void flush()
    }, 600)
    return () => window.clearTimeout(timer)
  }, [conversations, userId, loading, flush])

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!userId) return
      removedRef.current.forEach((id) => {
        conversationApi.removeKeepalive(id)
        deleteStoredConversationNow(userId, id)
      })
      const pending = new Set(readPending(userId))
      dirtyRef.current.forEach((id) => {
        const conv = latestRef.current.find((item) => item.id === id)
        if (!conv) return
        pending.add(id)
        conversationApi.saveKeepalive(conv)
      })
      writePending(userId, [...pending])
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      void flush()
    }
  }, [userId, flush])

  // 当前会话被删除后自动切到最近的一条
  useEffect(() => {
    if (activeId && !conversations.some((conv) => conv.id === activeId)) {
      const next = [...conversations].sort(compareConversations)[0]
      setActiveId(next?.id ?? null)
    }
  }, [activeId, conversations])

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === activeId) ?? null,
    [conversations, activeId]
  )

  const orderedConversations = useMemo(
    () => conversations.filter((conv) => conv.messages.length > 0).sort(compareConversations),
    [conversations]
  )

  const createConversation = useCallback((): Conversation => {
    const now = Date.now()
    const conversation: Conversation = {
      id: uid(),
      title: t.newChat,
      createdAt: now,
      updatedAt: now,
      messages: [],
      branches: { rootIds: [], activeLeafId: '', nodes: {} }
    }
    // 空白对话只留在当前页。没有内容时不进左侧列表，也不写入 IndexedDB 和接口
    setConversations((prev) => [conversation, ...prev.filter((conv) => conv.messages.length > 0)])
    setActiveId(conversation.id)
    return conversation
  }, [t])

  const selectConversation = useCallback((id: string) => {
    setActiveId(id)
  }, [])

  const applyCommitted = useCallback(
    async (id: string, next: Conversation) => {
      try {
        await putStoredConversation(userId, next)
      } catch {
        toast.error(strings().localWriteFailed)
      }
      const updated = latestRef.current.map((item) => (item.id === id ? next : item))
      latestRef.current = updated
      setConversations(updated)
    },
    [toast, userId]
  )

  const deleteConversation = useCallback(
    (id: string) =>
      enqueue(id, async () => {
        metaRef.current.add(id)
        try {
          const result = userId
            ? await conversationApi.removeResult(id)
            : { ok: true as const, msg: undefined }
          if (!result.ok) {
            toast.error(result.msg || strings().deleteFailed)
            return false
          }
          try {
            await deleteStoredConversation(userId, id)
          } catch {
            toast.error(strings().localDeleteFailed)
          }
          const updated = latestRef.current.filter((conv) => conv.id !== id)
          latestRef.current = updated
          setConversations(updated)
          dirtyRef.current.delete(id)
          removedRef.current.delete(id)
          goneRef.current.add(id)
          return true
        } finally {
          metaRef.current.delete(id)
        }
      }),
    [enqueue, toast, userId]
  )

  const togglePinConversation = useCallback(
    (id: string) =>
      enqueue(id, async () => {
        const current = latestRef.current.find((item) => item.id === id)
        if (!current) return false
        const next = { ...current, pinnedAt: current.pinnedAt ? undefined : Date.now() }
        metaRef.current.add(id)
        try {
          const result = await conversationApi.commit(next)
          if (!result.ok) {
            toast.error(result.msg || (next.pinnedAt ? strings().pinFailed : strings().unpinFailed))
            return false
          }
          await applyCommitted(id, next)
          return true
        } finally {
          metaRef.current.delete(id)
        }
      }),
    [applyCommitted, enqueue, toast]
  )

  const renameConversation = useCallback(
    (id: string, title: string) =>
      enqueue(id, async () => {
        const current = latestRef.current.find((item) => item.id === id)
        if (!current) return false
        const nextTitle = title.replace(/\s+/g, ' ').trim() || strings().newChat
        if (current.title === nextTitle) return true
        const next = { ...current, title: nextTitle }
        metaRef.current.add(id)
        try {
          const result = await conversationApi.commit(next)
          if (!result.ok) {
            toast.error(result.msg || strings().renameFailed)
            return false
          }
          await applyCommitted(id, next)
          return true
        } finally {
          metaRef.current.delete(id)
        }
      }),
    [applyCommitted, enqueue, toast]
  )

  /** 重新生成时丢掉当前这条回答及其后文，其他编辑版本保留 */
  const truncateFrom = useCallback((conversationId: string, messageId: string) => {
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== conversationId) return conv
        return applyBranches(conv, dropSubtree(ensureBranches(conv.branches, conv.messages), messageId))
      })
    )
    markDirty(conversationId)
  }, [markDirty])

  /**
   * 编辑用户消息：旧对话留在原版本里，新内容成为后一个版本。
   * 返回切换后的可见消息（末尾是新的用户消息）。
   */
  const forkUser = useCallback((conversationId: string, messageId: string, text: string) => {
    const conv = latestRef.current.find((item) => item.id === conversationId)
    if (!conv) return null
    const message: ChatMessage = {
      id: uid(),
      role: 'user',
      content: text,
      status: 'done',
      createdAt: Date.now()
    }
    const branches = forkUserMessage(ensureBranches(conv.branches, conv.messages), messageId, message)
    if (!branches) return null
    markDirty(conversationId)
    const visible = pathMessages(branches)
    setConversations((prev) =>
      prev.map((item) => (item.id === conversationId ? applyBranches(item, branches) : item))
    )
    return visible
  }, [markDirty])

  /** delta 为 -1 时看前一个版本，为 1 时看后一个版本 */
  const switchVersion = useCallback((conversationId: string, messageId: string, delta: -1 | 1) => {
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== conversationId) return conv
        const branches = switchMessageVersion(
          ensureBranches(conv.branches, conv.messages),
          messageId,
          delta
        )
        if (!branches) return conv
        // 只切换正在看的版本，不改更新时间，对话在列表里的位置保持不变
        return { ...applyBranches(conv, branches), updatedAt: conv.updatedAt }
      })
    )
    markDirty(conversationId)
  }, [markDirty])

  const messageVersions = useCallback((conversation: Conversation | null): Record<string, MessageVersion> => {
    if (!conversation) return {}
    const branches = ensureBranches(conversation.branches, conversation.messages)
    const versions: Record<string, MessageVersion> = {}
    conversation.messages.forEach((message) => {
      if (message.role !== 'user') return
      const version = versionOf(branches, message.id)
      if (version) versions[message.id] = version
    })
    return versions
  }, [])

  const appendMessages = useCallback((conversationId: string, messages: ChatMessage[]) => {
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== conversationId) return conv
        const firstUser = messages.find((msg) => msg.role === 'user')
        const title =
          isDefaultTitle(conv.title) && firstUser
            ? makeConversationTitle(firstUser.content)
            : conv.title
        const branches = appendMessagesToBranches(
          ensureBranches(conv.branches, conv.messages),
          messages
        )
        return { ...applyBranches(conv, branches), title }
      })
    )
    markDirty(conversationId)
  }, [markDirty])

  const patchMessage = useCallback(
    (conversationId: string, messageId: string, patch: Partial<ChatMessage>) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv
          const branches = ensureBranches(conv.branches, conv.messages)
          if (!branches.nodes[messageId]) return conv
          return applyBranches(conv, patchBranchMessage(branches, messageId, patch))
        })
      )
      markDirty(conversationId)
    },
    [markDirty]
  )

  const setConversationTitle = useCallback((conversationId: string, title: string) => {
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === conversationId && title ? { ...conv, title } : conv
      )
    )
    if (title) markDirty(conversationId)
  }, [markDirty])

  return {
    conversations: orderedConversations,
    loading,
    activeId,
    activeConversation,
    createConversation,
    selectConversation,
    deleteConversation,
    togglePinConversation,
    renameConversation,
    truncateFrom,
    forkUser,
    switchVersion,
    messageVersions,
    appendMessages,
    patchMessage,
    setConversationTitle
  }
}
