import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  putStoredConversationNow,
  putStoredConversations
} from '@/utils/conversationDb'
import { normalizeConversation } from '@/utils/storage'
import { uid } from '@/utils/id'

const DEFAULT_TITLE = '新对话'
const TITLE_MAX_LENGTH = 32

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
  if (!clean) return DEFAULT_TITLE
  return clean.length > TITLE_MAX_LENGTH ? `${clean.slice(0, TITLE_MAX_LENGTH)}…` : clean
}

export function useConversations(userId: number) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const latestRef = useRef(conversations)
  latestRef.current = conversations
  const dirtyRef = useRef(new Set<string>())
  const removedRef = useRef(new Set<string>())

  const markDirty = useCallback((id: string) => {
    removedRef.current.delete(id)
    dirtyRef.current.add(id)
  }, [])

  const markRemoved = useCallback((id: string) => {
    dirtyRef.current.delete(id)
    removedRef.current.add(id)
  }, [])

  const persistDelete = useCallback(async (id: string) => {
    let stored = true
    try {
      await deleteStoredConversation(userId, id)
    } catch {
      stored = false
    }
    const removed = userId ? await conversationApi.remove(id) : true
    if (!stored || !removed) removedRef.current.add(id)
    else removedRef.current.delete(id)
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
      if (removedRef.current.has(id)) {
        await persistDelete(id)
        continue
      }
      const conv = latestRef.current.find((item) => item.id === id)
      if (!conv) continue
      let stored = true
      try {
        await putStoredConversation(userId, conv)
      } catch {
        stored = false
      }
      const saved = await conversationApi.save(conv)
      if (!stored || !saved) dirtyRef.current.add(id)
    }
  }, [userId, persistDelete])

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
      if (local.length > 0) {
        applyList(local)
        clearLegacyConversationStorage(userId)
        return
      }
      const remoteRows = await conversationApi.list()
      if (cancelled || !remoteRows) return
      const remote = remoteRows
        .map(normalizeConversation)
        .filter((item): item is Conversation => item !== null)
      try {
        await putStoredConversations(userId, remote)
      } catch {
        // 接口结果先用来显示，本地写入失败时下次仍会再读接口
      }
      if (cancelled) return
      applyList(remote)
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

  // 流式输出时先写入 IndexedDB，再同步到接口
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
        deleteStoredConversationNow(userId, id)
        conversationApi.removeKeepalive(id)
      })
      dirtyRef.current.forEach((id) => {
        const conv = latestRef.current.find((item) => item.id === id)
        if (!conv) return
        putStoredConversationNow(userId, conv)
        conversationApi.saveKeepalive(conv)
      })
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
      title: DEFAULT_TITLE,
      createdAt: now,
      updatedAt: now,
      messages: [],
      branches: { rootIds: [], activeLeafId: '', nodes: {} }
    }
    // 空白对话只留在当前页。没有内容时不进左侧列表，也不写入 IndexedDB 和接口
    setConversations((prev) => [conversation, ...prev.filter((conv) => conv.messages.length > 0)])
    setActiveId(conversation.id)
    return conversation
  }, [])

  const selectConversation = useCallback((id: string) => {
    setActiveId(id)
  }, [])

  const deleteConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((conv) => conv.id !== id))
    markRemoved(id)
    void persistDelete(id)
  }, [markRemoved, persistDelete])

  const togglePinConversation = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === id
          ? { ...conv, pinnedAt: conv.pinnedAt ? undefined : Date.now() }
          : conv
      )
    )
    markDirty(id)
  }, [markDirty])

  const renameConversation = useCallback((id: string, title: string) => {
    const nextTitle = title.replace(/\s+/g, ' ').trim() || DEFAULT_TITLE
    setConversations((prev) =>
      prev.map((conv) => (conv.id === id ? { ...conv, title: nextTitle } : conv))
    )
    markDirty(id)
  }, [markDirty])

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
          conv.title === DEFAULT_TITLE && firstUser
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
