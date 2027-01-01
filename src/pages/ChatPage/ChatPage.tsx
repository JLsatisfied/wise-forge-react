import './ChatPage.css'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { paths } from '@/router/paths'
import { Drawer } from 'antd'
import { DownOutlined } from '@ant-design/icons'
import { authApi } from '@/api/auth'
import { displayTitle, strings } from '@/i18n/copy'
import { useI18n } from '@/i18n/useI18n'
import { useAuthStore } from '@/store/auth'
import { useConversations } from '@/hooks/useConversations'
import { useChatStream } from '@/hooks/useChatStream'
import { useSpeech } from '@/hooks/useSpeech'
import type { ChatContextItem, ChatMessage, Conversation } from '@/types'
import { collectFindHits } from '@/utils/findHits'
import { uid } from '@/utils/id'
import { setThemeActive } from '@/utils/theme'
import Sidebar from '@/components/chat/Sidebar/Sidebar'
import ChatHeader, { type ChatPresence } from '@/components/chat/ChatHeader/ChatHeader'
import MessageList, { type MessageListHandle } from '@/components/chat/MessageList/MessageList'
import Welcome from '@/components/chat/Welcome/Welcome'
import Composer, { type ComposerHandle } from '@/components/chat/Composer/Composer'
import ConversationFind from '@/components/chat/ConversationFind/ConversationFind'
import HtmlPreviewDrawer, { HtmlPreviewContext } from '@/components/chat/HtmlPreviewDrawer/HtmlPreviewDrawer'

const THINKING_STORAGE_KEY = 'wise-forge-react:thinking'
const WEB_SEARCH_STORAGE_KEY = 'wise-forge-react:web-search'

interface StartTurnParams {
  conversation: Conversation
  baseMessages: ChatMessage[]
  userText?: string
  includeUserMessage: boolean
  /** 从这条已停止的回答接着写，不再新增一条消息 */
  resume?: ChatMessage
  /** 编辑后重新生成时留在原位置，不滚到最新一条 */
  keepPosition?: boolean
}

export default function ChatPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const userId = user?.id ?? 0

  const {
    conversations,
    loading: conversationsLoading,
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
  } = useConversations(userId)

  const { streamingIds, send, stop } = useChatStream()
  const speech = useSpeech()

  const [input, setInputState] = useState('')
  const draftsRef = useRef(new Map<string, string>())
  const [thinking, setThinking] = useState(
    () => localStorage.getItem(THINKING_STORAGE_KEY) === '1'
  )
  const [webSearch, setWebSearch] = useState(
    () => localStorage.getItem(WEB_SEARCH_STORAGE_KEY) === '1'
  )
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showJump, setShowJump] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const messageListRef = useRef<MessageListHandle>(null)
  const composerRef = useRef<ComposerHandle>(null)
  const stickToBottomRef = useRef(true)
  const busyIdsRef = useRef(new Set<string>())
  /** 切换版本或编辑重发时按住滚动位置，避免跟着新内容跳走 */
  const holdScrollRef = useRef(false)
  /** 编辑重发后列表变短，不能据此重新打开「跟随底部」 */
  const freezeFollowRef = useRef(false)
  const scrollAnchorRef = useRef<{ messageId: string; top: number } | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  /** 选中态先画出来。长对话的正文放到下一帧再挂，避免点击后侧栏迟迟不亮 */
  const [threadId, setThreadId] = useState<string | null>(null)

  const activeMessages = activeConversation?.messages
  const threadReady = threadId === activeId
  const busy = Boolean(activeId && streamingIds.includes(activeId))
  const draftKey = activeId ?? ''

  const writeDraft = useCallback((key: string, value: string) => {
    if (value) draftsRef.current.set(key, value)
    else draftsRef.current.delete(key)
    if (key === (activeId ?? '')) setInputState(value)
  }, [activeId])

  const setInput = useCallback((value: string) => {
    writeDraft(draftKey, value)
  }, [draftKey, writeDraft])

  const scrollToBottom = useCallback((smooth = false) => {
    stickToBottomRef.current = true
    setShowJump(false)
    if (messageListRef.current) {
      messageListRef.current.scrollToEnd(smooth)
      return
    }
    const element = scrollRef.current
    if (!element) return
    element.scrollTo({ top: element.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  // 切换到另一段对话时回到最底部，并收起查找。输入框只显示这一段自己的草稿
  useEffect(() => {
    setInputState(draftsRef.current.get(activeId ?? '') ?? '')
    stickToBottomRef.current = true
    setShowJump(false)
    setFindOpen(false)
    setFindQuery('')
    setFindIndex(0)
    setPreviewHtml(null)
    if (threadId === activeId) scrollToBottom()
  }, [activeId, scrollToBottom, threadId])

  useEffect(() => {
    setThreadId(activeId)
  }, [activeId])

  // 流式输出时，只要用户仍在底部，就持续跟随最新内容。切换版本的那一次跳过。
  useEffect(() => {
    if (holdScrollRef.current) {
      holdScrollRef.current = false
      return
    }
    if (!stickToBottomRef.current) return
    scrollToBottom()
  }, [activeMessages, scrollToBottom])

  // 版本切换后，把同一条消息拉回点击前的屏幕位置
  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current
    const element = scrollRef.current
    if (!anchor || !element) return
    scrollAnchorRef.current = null
    const next = element.querySelector<HTMLElement>(`[data-message-id="${anchor.messageId}"]`)
    if (next) {
      element.scrollTop += next.getBoundingClientRect().top - anchor.top
    }
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 96
    if (freezeFollowRef.current) {
      freezeFollowRef.current = false
      stickToBottomRef.current = false
    } else {
      stickToBottomRef.current = nearBottom
    }
    setShowJump(!nearBottom)
  }, [activeMessages])

  useEffect(() => {
    return () => stop()
  }, [stop])

  useLayoutEffect(() => {
    setThemeActive(true)
    return () => setThemeActive(false)
  }, [])

  useEffect(() => {
    if (focusTick === 0) return
    composerRef.current?.focus()
  }, [focusTick])

  const handleScroll = () => {
    const element = scrollRef.current
    if (!element) return
    const nearBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight < 96
    stickToBottomRef.current = nearBottom
    setShowJump(!nearBottom)
  }

  /**
   * 一轮对话的统一入口：
   * - 普通发送：保留全部历史，追加用户消息 + 助手占位
   * - 编辑重发：baseMessages 已截断，重新追加用户消息
   * - 重新生成：baseMessages 截止到上一轮用户消息，只追加助手占位
   * - 继续生成：沿用已停止的回答，新内容接在原文后面
   */
  const startTurn = useCallback(
    async ({
      conversation,
      baseMessages,
      userText,
      includeUserMessage,
      resume,
      keepPosition
    }: StartTurnParams) => {
      if (busyIdsRef.current.has(conversation.id)) return
      busyIdsRef.current.add(conversation.id)

      const now = Date.now()
      const assistantMessage: ChatMessage = resume ?? {
        id: uid(),
        role: 'assistant',
        content: '',
        reasoning: '',
        status: 'streaming',
        createdAt: now
      }

      if (resume) {
        patchMessage(conversation.id, resume.id, { status: 'streaming', error: undefined })
      } else {
        const appended: ChatMessage[] = []
        if (includeUserMessage && userText) {
          appended.push({
            id: uid(),
            role: 'user',
            content: userText,
            status: 'done',
            createdAt: now
          })
        }
        appended.push(assistantMessage)
        appendMessages(conversation.id, appended)
        writeDraft(conversation.id, '')
      }

      if (keepPosition) {
        stickToBottomRef.current = false
      } else {
        stickToBottomRef.current = true
        setShowJump(false)
        requestAnimationFrame(() => scrollToBottom())
      }

      // 只把完整的历史回答带进上下文，停止 / 失败的半截回答不作为参考
      const context: ChatContextItem[] = baseMessages
        .filter(
          (item) =>
            item.content.trim() &&
            (item.role === 'user' || (item.role === 'assistant' && item.status === 'done'))
        )
        .map((item) => ({ role: item.role, content: item.content }))
      if (includeUserMessage && userText) {
        context.push({ role: 'user', content: userText })
      }
      if (resume?.content.trim()) {
        context.push({ role: 'assistant', content: resume.content })
        context.push({ role: 'user', content: strings().continuePrompt })
      }

      try {
        await send(
          {
            conversationId: conversation.id,
            messageId: assistantMessage.id,
            text: context,
            thinking,
            webSearch,
            generateTitle: !resume && baseMessages.length === 0 && includeUserMessage,
            seedContent: resume?.content ?? '',
            seedReasoning: resume?.reasoning ?? '',
            seedSources: resume?.sources,
            seedCitations: resume?.citations
          },
          {
            onPatch: (conversationId, messageId, patch) => {
              patchMessage(conversationId, messageId, patch)
            },
            onTitle: setConversationTitle,
            onFinish: (conversationId, messageId, status, error) => {
              patchMessage(
                conversationId,
                messageId,
                error ? { status, error, searching: false } : { status, searching: false }
              )
            }
          }
        )
      } finally {
        busyIdsRef.current.delete(conversation.id)
      }
    },
    [appendMessages, patchMessage, scrollToBottom, send, setConversationTitle, thinking, webSearch, writeDraft]
  )

  const handleSend = useCallback(
    (rawText?: string) => {
      const text = (rawText ?? input).trim()
      if (!text || contentLoading) return
      if (
        activeConversation &&
        activeConversation.messages.length === 0 &&
        conversations.some((item) => item.id === activeConversation.id)
      ) {
        return
      }

      let conversation = activeConversation
      if (!conversation) conversation = createConversation()

      void startTurn({
        conversation,
        baseMessages: conversation.messages,
        userText: text,
        includeUserMessage: true
      })
    },
    [activeConversation, contentLoading, conversations, createConversation, input, startTurn]
  )

  const handleEditMessage = useCallback(
    (messageId: string, text: string) => {
      const conversation = activeConversation
      if (!conversation || busyIdsRef.current.has(conversation.id)) return
      const scroller = scrollRef.current
      const current = scroller?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`)
      const baseMessages = forkUser(conversation.id, messageId, text)
      if (!baseMessages) return
      const edited = baseMessages[baseMessages.length - 1]
      if (current && edited) {
        scrollAnchorRef.current = { messageId: edited.id, top: current.getBoundingClientRect().top }
        holdScrollRef.current = true
        freezeFollowRef.current = true
      }

      speech.stop()
      void startTurn({
        conversation,
        baseMessages,
        includeUserMessage: false,
        keepPosition: true
      })
    },
    [activeConversation, forkUser, speech, startTurn]
  )

  const handleSwitchVersion = useCallback(
    (messageId: string, delta: -1 | 1) => {
      const conversation = activeConversation
      if (!conversation || busyIdsRef.current.has(conversation.id)) return
      const scroller = scrollRef.current
      const current = scroller?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`)
      if (scroller && current) {
        scrollAnchorRef.current = { messageId, top: current.getBoundingClientRect().top }
        holdScrollRef.current = true
      }
      speech.stop()
      switchVersion(conversation.id, messageId, delta)
    },
    [activeConversation, speech, switchVersion]
  )

  const versions = useMemo(
    () => messageVersions(activeConversation),
    [activeConversation, messageVersions]
  )

  const handleContinue = useCallback(
    (messageId: string) => {
      const conversation = activeConversation
      if (!conversation || busyIdsRef.current.has(conversation.id)) return
      const messages = conversation.messages
      const index = messages.findIndex((item) => item.id === messageId)
      const target = index >= 0 ? messages[index] : undefined
      if (!target || index !== messages.length - 1) return
      if (target.role !== 'assistant' || !target.content.trim()) return
      if (target.status !== 'stopped' && target.status !== 'error') return

      speech.stop()
      void startTurn({
        conversation,
        baseMessages: messages.slice(0, index),
        includeUserMessage: false,
        resume: target
      })
    },
    [activeConversation, speech, startTurn]
  )

  const handleRegenerate = useCallback(
    (messageId: string) => {
      const conversation = activeConversation
      if (!conversation || busyIdsRef.current.has(conversation.id)) return
      const index = conversation.messages.findIndex(
        (item) => item.id === messageId && item.role === 'assistant'
      )
      if (index < 0) return

      const baseMessages = conversation.messages.slice(0, index)
      if (!baseMessages.some((item) => item.role === 'user')) return

      speech.stop()
      truncateFrom(conversation.id, messageId)
      void startTurn({
        conversation,
        baseMessages,
        includeUserMessage: false
      })
    },
    [activeConversation, speech, startTurn, truncateFrom]
  )

  const handleSpeak = useCallback(
    (messageId: string, content: string) => {
      speech.speak(messageId, content)
    },
    [speech]
  )

  const handleNewChat = () => {
    speech.stop()
    const pendingKey = activeId ?? ''
    const currentEmpty = !activeConversation || activeConversation.messages.length === 0
    const pending = currentEmpty ? draftsRef.current.get(pendingKey) ?? '' : ''
    const created = createConversation()
    if (pending) {
      draftsRef.current.delete(pendingKey)
      draftsRef.current.set(created.id, pending)
    }
    setSidebarOpen(false)
    scrollToBottom()
  }

  const handleSelect = (id: string) => {
    speech.stop()
    selectConversation(id)
    setSidebarOpen(false)
  }

  const handleDelete = async (id: string) => {
    stop(id)
    speech.stop()
    draftsRef.current.delete(id)
    await deleteConversation(id)
  }

  const handleThinkingChange = (checked: boolean) => {
    if (busy) return
    setThinking(checked)
    localStorage.setItem(THINKING_STORAGE_KEY, checked ? '1' : '0')
  }

  const handleWebSearchChange = (checked: boolean) => {
    if (busy) return
    setWebSearch(checked)
    localStorage.setItem(WEB_SEARCH_STORAGE_KEY, checked ? '1' : '0')
  }

  const handleLogout = async () => {
    stop()
    speech.stop()
    const refreshToken = useAuthStore.getState().refreshToken
    try {
      await authApi.logout(refreshToken)
    } catch {
      // 后端不可用时也允许本地退出
    }
    useAuthStore.getState().clearSession()
    navigate(paths.login, { replace: true })
  }

  const title = displayTitle(activeConversation?.title)
  const hasMessages = Boolean(threadReady && activeMessages && activeMessages.length > 0)

  const presence: ChatPresence = useMemo(() => {
    if (!busy) return 'idle'
    const latest = activeMessages?.[activeMessages.length - 1]
    const started =
      latest?.role === 'assistant' &&
      (Boolean(latest.content.trim()) || Boolean(latest.reasoning?.trim()))
    return started ? 'generating' : 'connecting'
  }, [activeMessages, busy])

  const handlePickSuggestion = (prompt: string) => {
    if (activeId && busyIdsRef.current.has(activeId)) return
    setInput(prompt)
    setFocusTick((tick) => tick + 1)
  }

  const findRevision = useMemo(() => {
    if (!activeMessages) return ''
    return activeMessages.map((message) => `${message.id}:${message.content.length}`).join('|')
  }, [activeMessages])

  const findHits = useMemo(
    () => collectFindHits(activeMessages ?? [], findQuery),
    [activeMessages, findQuery]
  )
  const currentFindHit = findHits.length === 0 ? null : findHits[findIndex % findHits.length] ?? null
  const findHitKey = currentFindHit
    ? `${currentFindHit.messageId}:${currentFindHit.occurrence}:${findIndex}`
    : ''
  const findHitRef = useRef(currentFindHit)
  findHitRef.current = currentFindHit

  useEffect(() => {
    if (findIndex >= findHits.length) setFindIndex(0)
  }, [findHits.length, findIndex])

  useEffect(() => {
    const hit = findHitRef.current
    if (!findOpen || !hit) return
    stickToBottomRef.current = false
    messageListRef.current?.scrollToMessage(hit.messageId)
  }, [findHitKey, findOpen])

  const stepFind = (delta: number) => {
    setFindIndex((current) => {
      if (findHits.length <= 0) return 0
      return (current + delta + findHits.length) % findHits.length
    })
  }

  useEffect(() => {
    if (!hasMessages) return
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, .ant-modal')) return
      event.preventDefault()
      setFindOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasMessages])

  return (
    <HtmlPreviewContext.Provider value={setPreviewHtml}>
    <div className="chat-page">
      <aside className="chat-sidebar">
        <Sidebar
          conversations={conversations}
          loading={conversationsLoading}
          activeId={activeId}
          user={user}
          onNew={handleNewChat}
          onSelect={handleSelect}
          onDelete={handleDelete}
          onRename={renameConversation}
          onTogglePin={togglePinConversation}
          onLogout={handleLogout}
        />
      </aside>

      <Drawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        placement="left"
        width={288}
        closable={false}
        rootClassName="mobile-sidebar-drawer"
        styles={{ body: { padding: 0 } }}
      >
        <Sidebar
          conversations={conversations}
          loading={conversationsLoading}
          activeId={activeId}
          user={user}
          onNew={handleNewChat}
          onSelect={handleSelect}
          onDelete={handleDelete}
          onRename={renameConversation}
          onTogglePin={togglePinConversation}
          onLogout={handleLogout}
        />
      </Drawer>

      <main className="chat-main">
        <ChatHeader
          title={title}
          presence={presence}
          onOpenSidebar={() => setSidebarOpen(true)}
          findOpen={findOpen}
          onToggleFind={hasMessages ? () => setFindOpen((open) => !open) : undefined}
        />

        {hasMessages && findOpen && (
          <ConversationFind
            query={findQuery}
            index={findIndex}
            count={findHits.length}
            revision={findRevision}
            hit={currentFindHit}
            scrollerRef={scrollRef}
            onQuery={(value) => {
              setFindQuery(value)
              setFindIndex(0)
            }}
            onStep={stepFind}
            onClose={() => setFindOpen(false)}
          />
        )}

        <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className={hasMessages ? 'chat-column is-thread' : 'chat-column'}>
            {contentLoading ? (
              <div className="chat-loading" role="status">{t.loadingChat}</div>
            ) : !threadReady ? null : hasMessages ? (
              <MessageList
                ref={messageListRef}
                conversationId={activeId}
                messages={activeMessages!}
                scrollerRef={scrollRef}
                userAvatar={user?.img_url}
                userName={user?.nickname}
                busy={busy}
                speakingId={speech.speakingId}
                versions={versions}
                onEdit={handleEditMessage}
                onSwitchVersion={handleSwitchVersion}
                onRegenerate={handleRegenerate}
                onSpeak={handleSpeak}
                onContinue={handleContinue}
              />
            ) : (
              <Welcome userName={user?.nickname} onPick={handlePickSuggestion} />
            )}
          </div>
        </div>

        {showJump && (
          <button
            type="button"
            className="jump-bottom"
            onClick={() => scrollToBottom(true)}
            aria-label={t.scrollBottom}
          >
            <DownOutlined />
          </button>
        )}

        <div className="composer-area">
          <Composer
            ref={composerRef}
            value={input}
            onChange={setInput}
            onSend={() => handleSend()}
            onStop={() => {
              if (activeId) stop(activeId)
            }}
            streaming={busy}
            disabled={contentLoading || Boolean(
              activeConversation &&
              activeConversation.messages.length === 0 &&
              conversations.some((item) => item.id === activeConversation.id)
            )}
            thinking={thinking}
            onThinkingChange={handleThinkingChange}
            webSearch={webSearch}
            onWebSearchChange={handleWebSearchChange}
          />
        </div>
      </main>

      <HtmlPreviewDrawer html={previewHtml} onClose={() => setPreviewHtml(null)} />
    </div>
    </HtmlPreviewContext.Provider>
  )
}
