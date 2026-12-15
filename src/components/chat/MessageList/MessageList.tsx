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
  const [frame, setFrame] = useState({ id: conversationId, count: tailCount(messages) })

  if (frame.id !== conversationId) {
    pinBottomRef.current = true
    setFrame({ id: conversationId, count: tailCount(messages) })
  }

  const visibleCount = frame.id === conversationId ? frame.count : tailCount(messages)
  if (revealAll && frame.id === conversationId && visibleCount < messages.length) {
    setFrame({ id: conversationId, count: messages.length })
  }
  const start = Math.max(0, messages.length - visibleCount)
  const visible = messages.slice(start)
  const lastId = messages[messages.length - 1]?.id

  useEffect(() => {
    if (visibleCount >= messages.length) return
    const timer = window.requestAnimationFrame(() => {
      setFrame((current) => {
        if (current.id !== conversationId) return current
        return { id: current.id, count: Math.min(messages.length, current.count + BATCH_MESSAGES) }
      })
    })
    return () => window.cancelAnimationFrame(timer)
  }, [conversationId, messages.length, visibleCount])

  useLayoutEffect(() => {
    const scroller = listRef.current?.closest('.chat-scroll')
    if (!(scroller instanceof HTMLElement) || !pinBottomRef.current) return
    scroller.scrollTop = scroller.scrollHeight
    if (visibleCount >= messages.length) pinBottomRef.current = false
  }, [conversationId, messages.length, visibleCount])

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
