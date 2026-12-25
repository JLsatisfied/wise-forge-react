import './MessageList.css'
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ChatMessage, MessageVersion } from '@/types'
import MessageItem from '../MessageItem/MessageItem'

interface MessageListProps {
  conversationId?: string | null
  messages: ChatMessage[]
  scrollerRef: RefObject<HTMLDivElement | null>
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
}

export interface MessageListHandle {
  scrollToEnd: (smooth?: boolean) => void
  scrollToMessage: (messageId: string) => void
}

const MESSAGE_GAP = 30
const SCROLL_END_THRESHOLD = 96

function estimateMessageSize(message: ChatMessage | undefined): number {
  if (!message) return 120
  const chars = message.content.length + (message.reasoning?.length ?? 0)
  const lines = Math.max(1, Math.ceil(chars / 42))
  return 88 + lines * 26
}

function readThreadPadding(list: HTMLElement | null): { start: number; end: number } {
  const column = list?.parentElement
  if (!column) return { start: 36, end: 24 }
  const style = getComputedStyle(column)
  return {
    start: Number.parseFloat(style.getPropertyValue('--chat-pad-top')) || 36,
    end: Number.parseFloat(style.getPropertyValue('--chat-pad-bottom')) || 24
  }
}

const MessageList = forwardRef<MessageListHandle, MessageListProps>(function MessageList(
  {
    conversationId,
    messages,
    scrollerRef,
    userAvatar,
    userName,
    busy,
    speakingId,
    versions,
    onEdit,
    onSwitchVersion,
    onRegenerate,
    onSpeak,
    onContinue
  },
  ref
) {
  const listRef = useRef<HTMLDivElement>(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const [padding, setPadding] = useState({ start: 36, end: 24 })
  const lastId = messages[messages.length - 1]?.id

  const getItemKey = useCallback(
    (index: number) => messages[index]?.id ?? index,
    [messages]
  )

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: (index) => estimateMessageSize(messages[index]),
    getItemKey,
    anchorTo: 'end',
    followOnAppend: true,
    scrollEndThreshold: SCROLL_END_THRESHOLD,
    overscan: 6,
    gap: MESSAGE_GAP,
    paddingStart: padding.start,
    paddingEnd: padding.end
  })

  useImperativeHandle(
    ref,
    () => ({
      scrollToEnd(smooth = false) {
        virtualizer.scrollToEnd({ behavior: smooth ? 'smooth' : 'auto' })
      },
      scrollToMessage(messageId: string) {
        const index = messagesRef.current.findIndex((message) => message.id === messageId)
        if (index < 0) return
        virtualizer.scrollToIndex(index, { align: 'center' })
      }
    }),
    [virtualizer]
  )

  useLayoutEffect(() => {
    const list = listRef.current
    const column = list?.parentElement
    if (!list || !column) return
    const update = () => setPadding(readThreadPadding(list))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(column)
    return () => observer.disconnect()
  }, [conversationId])

  // 打开或切到一段对话时停在最新一条。高度要等消息量完才会准，所以交给虚拟列表自己校正
  useLayoutEffect(() => {
    if (messagesRef.current.length === 0) return
    virtualizer.scrollToEnd()
  }, [conversationId, virtualizer])

  // 图表撑开行高后，在绘制前改列表高度并停在底部，避免先闪出上一屏再跳回去
  useLayoutEffect(() => {
    const list = listRef.current
    const scroller = scrollerRef.current
    if (!list || !scroller) return
    const pendingRows = new Set<HTMLElement>()
    let pendingStick = false
    let scheduled = false

    const flushRowResize = () => {
      scheduled = false
      const rows = [...pendingRows]
      pendingRows.clear()
      const stick = pendingStick
      pendingStick = false
      if (!list.isConnected || !scroller.isConnected) return
      for (const row of rows) {
        if (!row.isConnected) continue
        const index = Number(row.dataset.index)
        if (!Number.isInteger(index)) continue
        // measureElement 在已有缓存时不会重读 DOM，必须直接写入新高度
        virtualizer.resizeItem(index, row.offsetHeight)
      }
      list.style.height = `${virtualizer.getTotalSize()}px`
      for (const item of virtualizer.getVirtualItems()) {
        const node = list.querySelector<HTMLElement>(`[data-index="${item.index}"]`)
        if (node) node.style.transform = `translateY(${item.start}px)`
      }
      if (stick) scroller.scrollTop = scroller.scrollHeight
    }

    const onRowResize = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const row = target.closest('.message-virtual-row')
      if (!(row instanceof HTMLElement)) return
      const index = Number(row.dataset.index)
      if (!Number.isInteger(index)) return
      pendingStick =
        pendingStick ||
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < SCROLL_END_THRESHOLD
      pendingRows.add(row)
      // 图表在 layout 阶段通知行高。resizeItem 会 flushSync，必须等这次提交结束再量
      if (scheduled) return
      scheduled = true
      queueMicrotask(flushRowResize)
    }
    list.addEventListener('wf-row-resize', onRowResize)
    return () => list.removeEventListener('wf-row-resize', onRowResize)
  }, [conversationId, scrollerRef, virtualizer])

  return (
    <div
      className="message-list is-virtual"
      ref={listRef}
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => {
        const message = messages[item.index]
        if (!message) return null
        return (
          <div
            key={item.key}
            className="message-virtual-row"
            data-index={item.index}
            ref={virtualizer.measureElement}
            style={{ transform: `translateY(${item.start}px)` }}
          >
            <MessageItem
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
          </div>
        )
      })}
    </div>
  )
})

export default MessageList
