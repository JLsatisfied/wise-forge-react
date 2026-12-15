import './MessageList.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatMessage, MessageVersion } from '@/types'
import MessageItem from '../MessageItem/MessageItem'

interface MessageListProps {
  conversationId?: string | null
  messages: ChatMessage[]
  userAvatar?: string
  userName?: string
  busy?: boolean
  speakingId?: string | null
  versions?: Record<string, MessageVersion>
  onEdit: (messageId: string, text: string) => void
  onSwitchVersion: (messageId: string, delta: -1 | 1) => void
  onRegenerate: (messageId: string) => void
  onSpeak: (messageId: string, content: string) => void
  onContinue: (messageId: string) => void
  /** 查找时一次渲染全部消息，才能定位到较早的内容 */
  revealAll?: boolean
}

const INITIAL_MESSAGES = 4
const INITIAL_CHARS = 4000
const BATCH_MESSAGES = 6

interface ListFrame {
  id: string | null | undefined
  count: number
  ids: string[]
}

function messageIds(messages: ChatMessage[]): string[] {
  return messages.map((message) => message.id)
}

/** 新消息接在原列表末尾，而不是切换版本或截断后换了一段 */
function isAppend(prev: string[], next: string[]): boolean {
  return next.length > prev.length && prev.every((id, index) => next[index] === id)
}

/** 先渲染末尾一小段，避免长对话在一次点击里解析完全部 Markdown */
function tailCount(messages: ChatMessage[]): number {
  let chars = 0
  let count = 0
  for (let index = messages.length - 1; index >= 0 && count < INITIAL_MESSAGES; index -= 1) {
    const message = messages[index]
    const size = message.content.length + (message.reasoning?.length ?? 0)
    if (count > 0 && chars + size > INITIAL_CHARS) break
    chars += size
    count += 1
  }
  return Math.max(count, messages.length === 0 ? 0 : 1)
}

export default function MessageList({
  conversationId,
  messages,
  userAvatar,
  userName,
  busy,
  speakingId,
  versions,
  onEdit,
  onSwitchVersion,
  onRegenerate,
  onSpeak,
  onContinue,
  revealAll = false
}: MessageListProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const pinBottomRef = useRef(true)
  const laidOutIdsRef = useRef<string[]>([])
  const ids = messageIds(messages)
  const [frame, setFrame] = useState<ListFrame>({
    id: conversationId,
    count: tailCount(messages),
    ids
  })

  if (frame.id !== conversationId) {
    pinBottomRef.current = true
    setFrame({ id: conversationId, count: tailCount(messages), ids })
  } else if (isAppend(frame.ids, ids)) {
    // 窗口按末尾截取。追加时如果不加长，长回答会先被卸掉，滚动条就停在顶部
    setFrame({
      id: conversationId,
      count: Math.min(ids.length, frame.count + (ids.length - frame.ids.length)),
      ids
    })
  } else if (
    frame.ids.length !== ids.length ||
    frame.ids.some((id, index) => id !== ids[index])
  ) {
    setFrame({ id: conversationId, count: frame.count, ids })
  }

  const idKey = ids.join('\0')
  const visibleCount = frame.id === conversationId ? frame.count : tailCount(messages)
  if (revealAll && frame.id === conversationId && visibleCount < messages.length) {
    setFrame({ id: conversationId, count: messages.length, ids })
  }
  const start = Math.max(0, messages.length - visibleCount)
  const visible = messages.slice(start)
  const lastId = messages[messages.length - 1]?.id

  useEffect(() => {
    if (visibleCount >= messages.length) return
    const timer = window.requestAnimationFrame(() => {
      setFrame((current) => {
        if (current.id !== conversationId) return current
        return { ...current, count: Math.min(messages.length, current.count + BATCH_MESSAGES) }
      })
    })
    return () => window.cancelAnimationFrame(timer)
  }, [conversationId, messages.length, visibleCount])

  useLayoutEffect(() => {
    const scroller = listRef.current?.closest('.chat-scroll')
    const nextIds = messageIds(messages)
    const appended = isAppend(laidOutIdsRef.current, nextIds)
    laidOutIdsRef.current = nextIds
    const follow = pinBottomRef.current || appended
    if (scroller instanceof HTMLElement && follow) scroller.scrollTop = scroller.scrollHeight
    if (visibleCount >= messages.length) pinBottomRef.current = false
  }, [conversationId, idKey, visibleCount])

  return (
    <div className="message-list" ref={listRef}>
      {visible.map((message) => (
        <MessageItem
          key={message.id}
          message={message}
          userAvatar={userAvatar}
          userName={userName}
          busy={busy}
          speaking={speakingId === message.id}
          version={versions?.[message.id]}
          onEdit={onEdit}
          onSwitchVersion={onSwitchVersion}
          onRegenerate={onRegenerate}
          onSpeak={onSpeak}
          canContinue={message.id === lastId}
          onContinue={onContinue}
        />
      ))}
    </div>
  )
}
