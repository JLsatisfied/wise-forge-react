import { useCallback, useRef, useState } from 'react'
import { ChatStreamError, DEFAULT_MODEL, streamChat } from '@/api/chat'
import { strings } from '@/i18n/copy'
import { getErrorMessage } from '@/api/http'
import type { ChatContextItem, MessageStatus, SearchCitation, SearchSource } from '@/types'
import { sameSourceUrl } from '@/utils/citations'

/** 流式刷新间隔：约 30 帧/秒，既保证「逐字」观感，又不会让 React 每帧都重渲染 */
const FLUSH_INTERVAL_MS = 32

const THINK_OPEN = '<think>'
const THINK_CLOSE = '</think>'

/**
 * 有的模型不走 reasoning_content，而是把思考过程夹在正文的 think 标签里。
 * 流式过程中标签可能还没闭合，未闭合的部分先算作思考，不显示在回答里。
 */
function separateThinkTags(raw: string) {
  let content = ''
  let reasoning = ''
  let cursor = 0
  let closed = false

  while (cursor < raw.length) {
    const start = raw.indexOf(THINK_OPEN, cursor)
    if (start < 0) {
      content += raw.slice(cursor)
      break
    }
    content += raw.slice(cursor, start)
    const from = start + THINK_OPEN.length
    const end = raw.indexOf(THINK_CLOSE, from)
    if (end < 0) {
      reasoning += raw.slice(from)
      break
    }
    reasoning += raw.slice(from, end)
    cursor = end + THINK_CLOSE.length
    closed = true
  }

  if (closed) content = content.replace(/^\s+/, '')
  return { content, reasoning }
}

interface SendParams {
  conversationId: string
  messageId: string
  text: ChatContextItem[]
  thinking: boolean
  webSearch: boolean
  /** 新会话的第一轮请求才让后端生成标题 */
  generateTitle: boolean
  /** 继续生成时带上已经写出的内容，新分片接在后面 */
  seedContent?: string
  seedReasoning?: string
  seedSources?: SearchSource[]
  seedCitations?: SearchCitation[]
}

interface SendHandlers {
  onPatch: (
    conversationId: string,
    messageId: string,
    patch: {
      content: string
      reasoning: string
      sources: SearchSource[]
      citations: SearchCitation[]
      searching: boolean
    }
  ) => void
  onTitle: (conversationId: string, title: string) => void
  onFinish: (
    conversationId: string,
    messageId: string,
    status: Exclude<MessageStatus, 'streaming'>,
    error?: string
  ) => void
}

export function useChatStream() {
  const [streamingIds, setStreamingIds] = useState<string[]>([])
  const controllersRef = useRef(new Map<string, AbortController>())

  const markStreaming = (conversationId: string, streaming: boolean) => {
    setStreamingIds((current) => {
      const has = current.includes(conversationId)
      if (streaming === has) return current
      return streaming
        ? current.concat(conversationId)
        : current.filter((id) => id !== conversationId)
    })
  }

  /** 传入会话 id 只停这一段；不传则停掉当前所有生成 */
  const stop = useCallback((conversationId?: string) => {
    if (conversationId) {
      controllersRef.current.get(conversationId)?.abort()
      return
    }
    for (const controller of controllersRef.current.values()) controller.abort()
  }, [])

  const send = useCallback(async (params: SendParams, handlers: SendHandlers) => {
    if (controllersRef.current.has(params.conversationId)) return

    const controller = new AbortController()
    controllersRef.current.set(params.conversationId, controller)
    markStreaming(params.conversationId, true)

    let content = params.seedContent ?? ''
    let reasoning = params.seedReasoning ?? ''
    let searching = false
    const sources: SearchSource[] = (params.seedSources ?? []).slice()
    const citations: SearchCitation[] = (params.seedCitations ?? []).slice()
    const seenCitations = new Set(citations.map((citation) => `${citation.end}:${citation.url}`))
    let timer: number | null = null
    let lastFlush = 0

    const visible = () => {
      const peeled = separateThinkTags(content)
      return {
        content: peeled.content,
        reasoning: reasoning + peeled.reasoning,
        sources: sources.slice(),
        citations: citations.slice(),
        searching
      }
    }

    const flush = () => {
      if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
      }
      lastFlush = performance.now()
      handlers.onPatch(params.conversationId, params.messageId, visible())
    }

    const schedule = () => {
      if (timer !== null) return
      const wait = Math.max(0, FLUSH_INTERVAL_MS - (performance.now() - lastFlush))
      timer = window.setTimeout(flush, wait)
    }

    try {
      await streamChat(
        {
          text: params.text,
          moduleId: DEFAULT_MODEL,
          thinking: params.thinking,
          webSearch: params.webSearch,
          title: params.generateTitle
        },
        {
          onDelta: (delta) => {
            content += delta
            schedule()
          },
          onReasoning: (delta) => {
            reasoning += delta
            schedule()
          },
          onTitle: (title) => {
            handlers.onTitle(params.conversationId, title)
          },
          onSearch: (update) => {
            searching = update.searching
            for (const source of update.sources) {
              const index = sources.findIndex((item) => sameSourceUrl(item.url, source.url))
              if (index < 0) {
                sources.push(source)
                continue
              }
              const current = sources[index]
              sources[index] = {
                ...source,
                ...current,
                snippet: current.snippet || source.snippet,
                siteIcon: current.siteIcon || source.siteIcon,
                siteName: current.siteName || source.siteName,
                publishedAt: current.publishedAt || source.publishedAt,
                title: current.title && current.title !== current.url ? current.title : source.title || current.title
              }
            }
            for (const citation of update.citations) {
              const key = `${citation.end}:${citation.url}`
              if (seenCitations.has(key)) continue
              seenCitations.add(key)
              citations.push(citation)
            }
            schedule()
          }
        },
        controller.signal
      )
      flush()
      const shown = visible()
      if (!shown.content.trim() && !shown.reasoning.trim()) {
        handlers.onFinish(
          params.conversationId,
          params.messageId,
          'error',
          strings().emptyReply
        )
      } else {
        handlers.onFinish(params.conversationId, params.messageId, 'done')
      }
    } catch (error) {
      flush()
      const shown = visible()
      const partial = Boolean(shown.content.trim() || shown.reasoning.trim())
      // 断网时上游已经停了，但半截回答还在。标成已停止，保存后才能继续生成。
      if (controller.signal.aborted || (partial && !(error instanceof ChatStreamError))) {
        handlers.onFinish(params.conversationId, params.messageId, 'stopped')
      } else {
        handlers.onFinish(
          params.conversationId,
          params.messageId,
          'error',
          getErrorMessage(error, strings().serviceDown)
        )
      }
    } finally {
      if (timer !== null) window.clearTimeout(timer)
      if (controllersRef.current.get(params.conversationId) === controller) {
        controllersRef.current.delete(params.conversationId)
        markStreaming(params.conversationId, false)
      }
    }
  }, [])

  return {
    streamingIds,
    send,
    stop
  }
}
