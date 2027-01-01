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
  getStoredConversation,
  listStoredConversations,
  putStoredConversation,
  syncStoredConversations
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

function hasBranches(conversation: Conversation): boolean {
  return Boolean(conversation.branches && Object.keys(conversation.branches.nodes).length > 0)
}

function withMeta(conversation: Conversation, meta: Conversation): Conversation {
  return {
    ...conversation,
    title: meta.title,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    pinnedAt: meta.pinnedAt
  }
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
  const [contentLoading, setContentLoading] = useState(false)

  const latestRef = useRef(conversations)
  latestRef.current = conversations
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const dirtyRef = useRef(new Set<string>())
  const removedRef = useRef(new Set<string>())
  // 重命名、置顶、删除请求进行中时，普通保存先让路，避免用旧快照覆盖接口结果
  const metaRef = useRef(new Set<string>())
  const goneRef = useRef(new Set<string>())
  const listedRef = useRef(new Set<string>())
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

  const rememberConversation = useCallback((id: string, next: Conversation) => {
    const updated = latestRef.current.map((item) => (item.id === id ? next : item))
    latestRef.current = updated
    setConversations(updated)
    return next
  }, [])

  const loadContent = useCallback(async (id: string): Promise<Conversation | null> => {
    const current = latestRef.current.find((item) => item.id === id)
    if (!current) return null
    if (hasBranches(current)) return current
    if (id === activeIdRef.current) setContentLoading(true)
    try {
      try {
        const stored = normalizeConversation(await getStoredConversation(userId, id))
        if (stored && hasBranches(stored)) {
          const latest = latestRef.current.find((item) => item.id === id) ?? current
          return rememberConversation(id, withMeta(stored, latest))
        }
      } catch {
        // 本地库读失败时再向接口取正文
      }

      const remote = normalizeConversation(await conversationApi.detail(id))
      if (!remote || !hasBranches(remote)) {
        toast.error(strings().conversationLoadFailed)
        return null
      }
      const latest = latestRef.current.find((item) => item.id === id) ?? current
      if (dirtyRef.current.has(id) || readPending(userId).includes(id)) {
        return hasBranches(latest) ? latest : remote
      }
      const next = rememberConversation(id, withMeta(remote, latest))
      try {
        await putStoredConversation(userId, next)
      } catch {
        toast.error(strings().localWriteFailed)
      }
      return next
    } catch {
      toast.error(strings().conversationLoadFailed)
      return null
    } finally {
      if (id === activeIdRef.current) setContentLoading(false)
    }
  }, [rememberConversation, toast, userId])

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
        const ready = hasBranches(conv) ? conv : await loadContent(id)
        if (!ready || !hasBranches(ready)) {
          dirtyRef.current.add(id)
          return
        }
        const result = await conversationApi.commit(ready)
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
  }, [enqueue, userId, persistDelete, loadContent])

  // 标题先读 IndexedDB。本地没有记录时再向列表接口查询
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
      latestRef.current = merged
      setConversations(merged)
      setActiveId((current) => {
        if (current && merged.some((item) => item.id === current)) return current
        return [...merged].sort(compareConversations)[0]?.id ?? null
      })
    }

    const openCurrent = (rows: Conversation[]) => {
      const currentId =
        activeIdRef.current && rows.some((item) => item.id === activeIdRef.current)
          ? activeIdRef.current
          : [...rows].sort(compareConversations)[0]?.id ?? null
      if (!currentId) return
      activeIdRef.current = currentId
      const current = rows.find((item) => item.id === currentId)
      if (current && !hasBranches(current)) setContentLoading(true)
      void loadContent(currentId)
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
        listedRef.current = new Set(local.map((item) => item.id))
        applyList(local)
        clearLegacyConversationStorage(userId)
        openCurrent(local)
        return
      }

      const remoteRows = await conversationApi.list()
      if (cancelled || !remoteRows) return
      const remote = remoteRows
        .map(normalizeConversation)
        .filter((item): item is Conversation => item !== null)
      listedRef.current = new Set(remote.map((item) => item.id))
      try {
        await syncStoredConversations(
          userId,
          remote,
          remote.map((item) => item.id)
        )
      } catch {
        // 接口结果先用来显示，本地写入失败时下次仍会再读接口
      }
      if (cancelled) return
      applyList(remote)
      clearLegacyConversationStorage(userId)
      openCurrent(remote)
    }
    load()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId, loadContent])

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

  // 打开已保存的对话时，正文还没到就按会话 id 再取一次
  useEffect(() => {
    if (loading || !activeId || !listedRef.current.has(activeId)) return
    const current = latestRef.current.find((item) => item.id === activeId)
    if (current && !hasBranches(current)) void loadContent(activeId)
  }, [activeId, conversations, loading, loadContent])

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === activeId) ?? null,
    [conversations, activeId]
  )

  const orderedConversations = useMemo(
    () => conversations
      .filter((conv) => conv.messages.length > 0 || listedRef.current.has(conv.id))
      .sort(compareConversations),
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
    setConversations((prev) => [
      conversation,
      ...prev.filter((conv) => conv.messages.length > 0 || listedRef.current.has(conv.id))
    ])
    activeIdRef.current = conversation.id
    setActiveId(conversation.id)
    setContentLoading(false)
    return conversation
  }, [t])

  // 当前会话被删除后不改选其他对话，进入空白新对话
  useEffect(() => {
    if (activeId && !conversations.some((conv) => conv.id === activeId)) {
      createConversation()
    }
  }, [activeId, conversations, createConversation])

  const selectConversation = useCallback((id: string) => {
    activeIdRef.current = id
    setActiveId(id)
    const current = latestRef.current.find((item) => item.id === id)
    if (current && !hasBranches(current) && listedRef.current.has(id)) setContentLoading(true)
    void loadContent(id)
  }, [loadContent])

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
        const pinnedAt = current.pinnedAt ? 0 : 1
        const next = { ...current, pinnedAt: pinnedAt ? 1 : undefined }
        metaRef.current.add(id)
        try {
          const result = await conversationApi.pin(id, pinnedAt)
          if (!result.ok) {
            toast.error(result.msg || (pinnedAt ? strings().pinFailed : strings().unpinFailed))
            return false
          }
          await applyCommitted(id, next)
          toast.success(pinnedAt ? strings().pinSuccess : strings().unpinSuccess)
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
        const ready = hasBranches(current) ? current : await loadContent(id)
        if (!ready) return false
        const nextTitle = title.replace(/\s+/g, ' ').trim() || strings().newChat
        if (ready.title === nextTitle) return true
        const next = { ...ready, title: nextTitle }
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
    [applyCommitted, enqueue, loadContent, toast]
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
    contentLoading,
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
